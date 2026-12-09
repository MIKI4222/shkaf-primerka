// Converts a GLB file into a 64-byte aligned USDZ with exact target W x H x D metres,
// centered at X=0, Y=0..H, Z=-D/2..D/2, stripping any stray "FLOOR" helper meshes.
import fs from "node:fs";
import path from "node:path";
import * as THREE from "../public/vendor/three.module.min.js";
import { buildUsdz } from "../public/_worker.js";

const encoder = new TextEncoder();
const n4 = (v) => Number(v.toFixed(4));

function readGlb(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("Not a GLB file");
  const jsonLen = dv.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jsonLen)));
  const binStart = 20 + jsonLen;
  const binLen = dv.getUint32(binStart, true);
  const bin = buf.subarray(binStart + 8, binStart + 8 + binLen);
  return { gltf, bin };
}

function readAccessor(gltf, bin, accIndex) {
  const acc = gltf.accessors[accIndex];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const compCount = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const stride = bv.byteStride || 0;

  const readVal = (off, compType) => {
    const dv = new DataView(bin.buffer, bin.byteOffset + off, 4);
    if (compType === 5126) return dv.getFloat32(0, true);
    if (compType === 5123) return dv.getUint16(0, true);
    if (compType === 5125) return dv.getUint32(0, true);
    if (compType === 5121) return bin[off];
    throw new Error(`Unsupported componentType ${compType}`);
  };
  const compBytes = { 5126: 4, 5123: 2, 5125: 4, 5121: 1 }[acc.componentType];
  const elemSize = stride || compCount * compBytes;

  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const base = byteOffset + i * elemSize;
    for (let c = 0; c < compCount; c++) {
      out.push(readVal(base + c * compBytes, acc.componentType));
    }
  }
  return out;
}

function nodeLocalMatrix(node) {
  const m = new THREE.Matrix4();
  if (node.matrix) {
    m.fromArray(node.matrix);
  } else {
    const pos = new THREE.Vector3(...(node.translation || [0, 0, 0]));
    const quat = new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1]));
    const scl = new THREE.Vector3(...(node.scale || [1, 1, 1]));
    m.compose(pos, quat, scl);
  }
  return m;
}

function collectMeshInstances(gltf) {
  const instances = [];
  const walk = (nodeIdx, parentMat) => {
    const node = gltf.nodes[nodeIdx];
    const worldMat = parentMat.clone().multiply(nodeLocalMatrix(node));
    if (typeof node.mesh === "number") {
      const mesh = gltf.meshes[node.mesh];
      if (!/^floor$/i.test((mesh.name || "").trim())) {
        instances.push({ mesh, worldMat });
      }
    }
    if (Array.isArray(node.children)) {
      for (const childIdx of node.children) walk(childIdx, worldMat);
    }
  };
  const scene = gltf.scenes[gltf.scene || 0];
  for (const rootIdx of scene.nodes || []) {
    walk(rootIdx, new THREE.Matrix4());
  }
  return instances;
}

function tuple(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(`(${arr.slice(i, i + size).map(n4).join(", ")})`);
  }
  return out.join(", ");
}

export function convertGlbToUsdz(glbPath, outUsdzPath, targetW, targetH, targetD) {
  const buf = new Uint8Array(fs.readFileSync(glbPath));
  const { gltf, bin } = readGlb(buf);
  const instances = collectMeshInstances(gltf);

  // Pass 1: compute raw world-space bounds across all non-floor primitives
  const rawBox = new THREE.Box3();
  const parsedPrims = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (const { mesh, worldMat } of instances) {
    const normMat = new THREE.Matrix3().getNormalMatrix(worldMat);
    for (const prim of mesh.primitives || []) {
      const pos = readAccessor(gltf, bin, prim.attributes.POSITION);
      const norm =
        typeof prim.attributes.NORMAL === "number"
          ? readAccessor(gltf, bin, prim.attributes.NORMAL)
          : null;
      const uv =
        typeof prim.attributes.TEXCOORD_0 === "number"
          ? readAccessor(gltf, bin, prim.attributes.TEXCOORD_0)
          : null;
      const idx =
        typeof prim.indices === "number"
          ? readAccessor(gltf, bin, prim.indices)
          : Array.from({ length: pos.length / 3 }, (_, i) => i);

      const worldPos = new Float32Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(worldMat);
        worldPos[i] = v.x;
        worldPos[i + 1] = v.y;
        worldPos[i + 2] = v.z;
        rawBox.expandByPoint(v);
      }

      const worldNorm = new Float32Array(pos.length);
      if (norm) {
        for (let i = 0; i < norm.length; i += 3) {
          n.set(norm[i], norm[i + 1], norm[i + 2]).applyMatrix3(normMat).normalize();
          worldNorm[i] = n.x;
          worldNorm[i + 1] = n.y;
          worldNorm[i + 2] = n.z;
        }
      }

      parsedPrims.push({
        worldPos,
        worldNorm: norm ? worldNorm : null,
        uv,
        idx,
        materialIdx: typeof prim.material === "number" ? prim.material : -1,
      });
    }
  }

  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);

  const sx = targetW / rawSize.x;
  const sy = targetH / rawSize.y;
  const sz = targetD / rawSize.z;

  // Extract embedded baseColor textures
  const extraFiles = [];
  const texFileByImageIdx = new Map();
  (gltf.images || []).forEach((img, i) => {
    if (typeof img.bufferView !== "number") return;
    const bv = gltf.bufferViews[img.bufferView];
    const start = bv.byteOffset || 0;
    const bytes = bin.subarray(start, start + bv.byteLength);
    const ext = img.mimeType === "image/jpeg" ? "jpg" : "png";
    const fileName = `tex_${i}.${ext}`;
    texFileByImageIdx.set(i, fileName);
    extraFiles.push({ name: fileName, data: bytes });
  });

  // Build USDA
  const lines = [
    "#usda 1.0",
    "(",
    '    defaultPrim = "Wardrobe"',
    "    metersPerUnit = 1",
    '    upAxis = "Y"',
    ")",
    "",
    'def Xform "Wardrobe" (',
    '    kind = "component"',
    ")",
    "{",
  ];

  parsedPrims.forEach((p, primIdx) => {
    const scaledPos = [];
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.worldPos.length; i += 3) {
      const px = (p.worldPos[i] - rawCenter.x) * sx;
      const py = (p.worldPos[i + 1] - rawBox.min.y) * sy;
      const pz = (p.worldPos[i + 2] - rawCenter.z) * sz;
      scaledPos.push(px, py, pz);
      if (px < min[0]) min[0] = px;
      if (py < min[1]) min[1] = py;
      if (pz < min[2]) min[2] = pz;
      if (px > max[0]) max[0] = px;
      if (py > max[1]) max[1] = py;
      if (pz > max[2]) max[2] = pz;
    }

    const triCount = Math.floor(p.idx.length / 3);
    const counts = new Array(triCount).fill(3);

    lines.push(
      `    def Mesh "Part_${primIdx}"`,
      "    {",
      `        float3[] extent = [(${n4(min[0])}, ${n4(min[1])}, ${n4(min[2])}), (${n4(max[0])}, ${n4(max[1])}, ${n4(max[2])})]`,
      `        int[] faceVertexCounts = [${counts.join(", ")}]`,
      `        int[] faceVertexIndices = [${p.idx.join(", ")}]`,
      `        point3f[] points = [${tuple(scaledPos, 3)}]`
    );

    if (p.worldNorm) {
      lines.push(
        `        normal3f[] normals = [${tuple(Array.from(p.worldNorm), 3)}] (`,
        '            interpolation = "vertex"',
        "        )"
      );
    }

    if (p.uv) {
      const usdUvs = [];
      for (let i = 0; i < p.uv.length; i += 2) {
        usdUvs.push(p.uv[i], 1 - p.uv[i + 1]);
      }
      lines.push(
        `        texCoord2f[] primvars:st = [${tuple(usdUvs, 2)}] (`,
        '            interpolation = "vertex"',
        "        )"
      );
    }

    lines.push('        uniform token subdivisionScheme = "none"');
    if (p.materialIdx >= 0) {
      lines.push(`        rel material:binding = </Wardrobe/Materials/Mat_${p.materialIdx}>`);
    }
    lines.push("    }", "");
  });

  lines.push('    def Scope "Materials"', "    {");
  (gltf.materials || []).forEach((mat, mIdx) => {
    const pbr = mat.pbrMetallicRoughness || {};
    const baseFactor = pbr.baseColorFactor || [0.8, 0.8, 0.8, 1];
    const metallic = typeof pbr.metallicFactor === "number" ? pbr.metallicFactor : 0;
    const roughness = typeof pbr.roughnessFactor === "number" ? pbr.roughnessFactor : 0.6;
    const texInfo = pbr.baseColorTexture;
    let texFile = null;
    if (texInfo && typeof texInfo.index === "number") {
      const texObj = gltf.textures && gltf.textures[texInfo.index];
      if (texObj && typeof texObj.source === "number") {
        texFile = texFileByImageIdx.get(texObj.source) || null;
      }
    }

    lines.push(
      `        def Material "Mat_${mIdx}"`,
      "        {",
      `            token outputs:surface.connect = </Wardrobe/Materials/Mat_${mIdx}/PBR.outputs:surface>`,
      '            def Shader "PBR"',
      "            {",
      '                uniform token info:id = "UsdPreviewSurface"',
      texFile
        ? `                color3f inputs:diffuseColor.connect = </Wardrobe/Materials/Mat_${mIdx}/Tex.outputs:rgb>`
        : `                color3f inputs:diffuseColor = (${n4(baseFactor[0])}, ${n4(baseFactor[1])}, ${n4(baseFactor[2])})`,
      `                float inputs:metallic = ${n4(metallic)}`,
      `                float inputs:roughness = ${n4(roughness)}`,
      "                token outputs:surface",
      "            }"
    );
    if (texFile) {
      lines.push(
        '            def Shader "Tex"',
        "            {",
        '                uniform token info:id = "UsdUVTexture"',
        `                asset inputs:file = @${texFile}@`,
        `                float2 inputs:st.connect = </Wardrobe/Materials/Mat_${mIdx}/UV.outputs:result>`,
        '                token inputs:sourceColorSpace = "sRGB"',
        '                token inputs:wrapS = "repeat"',
        '                token inputs:wrapT = "repeat"',
        "                float3 outputs:rgb",
        "            }",
        '            def Shader "UV"',
        "            {",
        '                uniform token info:id = "UsdPrimvarReader_float2"',
        '                string inputs:varname = "st"',
        "                float2 outputs:result",
        "            }"
      );
    }
    lines.push("        }", "");
  });
  lines.push("    }", "}", "");

  const usda = encoder.encode(lines.join("\n"));
  // Only include textures that are actually referenced by a material
  const usedFiles = new Set();
  const usdaText = lines.join("\n");
  const filteredExtra = extraFiles.filter((f) => {
    if (usedFiles.has(f.name)) return false;
    if (usdaText.includes(`@${f.name}@`)) {
      usedFiles.add(f.name);
      return true;
    }
    return false;
  });

  const usdzBytes = buildUsdz([{ name: "wardrobe.usda", data: usda }, ...filteredExtra]);
  fs.writeFileSync(outUsdzPath, usdzBytes);
  return {
    outUsdzPath,
    bytes: usdzBytes.length,
    rawSize: [n4(rawSize.x), n4(rawSize.y), n4(rawSize.z)],
    target: [targetW, targetH, targetD],
    textures: filteredExtra.map((f) => f.name),
  };
}

if (process.argv[1] && process.argv[1].endsWith("glb-to-usdz.mjs")) {
  const jobs = [
    ["public/assets/shk276/wardrobe.glb", "public/assets/shk276/wardrobe.usdz", 2.2, 2.35, 0.66],
    ["public/assets/ledger/wardrobe.glb", "public/assets/ledger/wardrobe.usdz", 1.5, 2.0, 0.57],
    ["public/assets/nightstand/wardrobe.glb", "public/assets/nightstand/wardrobe.usdz", 0.5, 0.55, 0.45],
  ];
  for (const [src, dst, w, h, d] of jobs) {
    console.log(convertGlbToUsdz(src, dst, w, h, d));
  }
}
