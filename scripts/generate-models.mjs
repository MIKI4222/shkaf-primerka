import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const outDir = path.join(projectRoot, "public", "models");

// Wardrobe «Орех» test model dimensions in meters:
// Width (X): 1.80 m [-0.90 .. +0.90]
// Height (Y): 2.40 m [0.00 .. +2.40] (standing on Y=0 floor)
// Depth (Z): 0.60 m [-0.30 .. +0.30]

const MATERIALS = [
  {
    name: "WalnutBody",
    baseColorFactor: [0.39, 0.25, 0.14, 1.0],
    linearColor: [0.39, 0.25, 0.14],
    metallicFactor: 0.0,
    roughnessFactor: 0.68,
  },
  {
    name: "WalnutSlat",
    baseColorFactor: [0.27, 0.16, 0.09, 1.0],
    linearColor: [0.27, 0.16, 0.09],
    metallicFactor: 0.0,
    roughnessFactor: 0.72,
  },
  {
    name: "PlinthDark",
    baseColorFactor: [0.11, 0.08, 0.06, 1.0],
    linearColor: [0.11, 0.08, 0.06],
    metallicFactor: 0.0,
    roughnessFactor: 0.85,
  },
  {
    name: "BronzeHandle",
    baseColorFactor: [0.22, 0.18, 0.13, 1.0],
    linearColor: [0.22, 0.18, 0.13],
    metallicFactor: 0.85,
    roughnessFactor: 0.32,
  },
];

function createBoxGeometry(x0, y0, z0, x1, y1, z1) {
  const positions = [
    // Front (+Z)
    x0, y0, z1,  x1, y0, z1,  x1, y1, z1,  x0, y1, z1,
    // Back (-Z)
    x1, y0, z0,  x0, y0, z0,  x0, y1, z0,  x1, y1, z0,
    // Right (+X)
    x1, y0, z1,  x1, y0, z0,  x1, y1, z0,  x1, y1, z1,
    // Left (-X)
    x0, y0, z0,  x0, y0, z1,  x0, y1, z1,  x0, y1, z0,
    // Top (+Y)
    x0, y1, z1,  x1, y1, z1,  x1, y1, z0,  x0, y1, z0,
    // Bottom (-Y)
    x0, y0, z0,  x1, y0, z0,  x1, y0, z1,  x0, y0, z1,
  ];

  const normals = [
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
    0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
  ];

  const indices = [];
  for (let face = 0; face < 6; face++) {
    const base = face * 4;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  return { positions, normals, indices };
}

function buildWardrobeParts() {
  const parts = [];

  // 1. Plinth (цоколь): Y [0.00 .. 0.08]
  parts.push({
    name: "Plinth",
    materialIndex: 2,
    bounds: [-0.88, 0.0, -0.29, 0.88, 0.08, 0.24],
  });

  // 2. Main Carcass (корпус): 1.80m wide, Y [0.08 .. 2.40], Z [-0.30 .. 0.27]
  parts.push({
    name: "Carcass",
    materialIndex: 0,
    bounds: [-0.9, 0.08, -0.3, 0.9, 2.4, 0.27],
  });

  // 3. Three Doors: Z [0.27 .. 0.292]
  const doors = [
    { name: "DoorLeft", x0: -0.896, x1: -0.303 },
    { name: "DoorCenter", x0: -0.296, x1: 0.296 },
    { name: "DoorRight", x0: 0.303, x1: 0.896 },
  ];

  for (const door of doors) {
    parts.push({
      name: door.name,
      materialIndex: 0,
      bounds: [door.x0, 0.084, 0.27, door.x1, 2.396, 0.292],
    });

    // Vertical walnut slats on each door for visual texture in AR
    const doorWidth = door.x1 - door.x0;
    const slatCount = 5;
    const margin = 0.04;
    const usable = doorWidth - margin * 2;
    const step = usable / (slatCount - 1);
    const slatHalfW = 0.008;

    for (let i = 0; i < slatCount; i++) {
      const cx = door.x0 + margin + i * step;
      parts.push({
        name: `${door.name}_Slat_${i + 1}`,
        materialIndex: 1,
        bounds: [cx - slatHalfW, 0.11, 0.292, cx + slatHalfW, 2.37, 0.296],
      });
    }
  }

  // 4. Three Vertical Dark-Bronze Handles reaching Z = 0.30 (exact 0.60m depth)
  const handlePositions = [
    { name: "HandleLeft", x0: -0.345, x1: -0.328 },
    { name: "HandleCenter", x0: 0.235, x1: 0.252 },
    { name: "HandleRight", x0: 0.328, x1: 0.345 },
  ];

  for (const h of handlePositions) {
    parts.push({
      name: h.name,
      materialIndex: 3,
      bounds: [h.x0, 0.92, 0.292, h.x1, 1.48, 0.3],
    });
  }

  return parts.map((p) => ({
    ...p,
    geom: createBoxGeometry(...p.bounds),
  }));
}

function buildGlb(parts) {
  // Group geometry into 4 primitives (one per material) on a single Mesh for compact, clean glTF 2.0
  const byMaterial = MATERIALS.map(() => ({
    positions: [],
    normals: [],
    indices: [],
    vertexOffset: 0,
  }));

  for (const part of parts) {
    const bucket = byMaterial[part.materialIndex];
    bucket.positions.push(...part.geom.positions);
    bucket.normals.push(...part.geom.normals);
    for (const idx of part.geom.indices) {
      bucket.indices.push(idx + bucket.vertexOffset);
    }
    bucket.vertexOffset += part.geom.positions.length / 3;
  }

  const binChunks = [];
  let byteOffset = 0;

  const bufferViews = [];
  const accessors = [];
  const primitives = [];

  for (let matIdx = 0; matIdx < MATERIALS.length; matIdx++) {
    const b = byMaterial[matIdx];
    if (b.indices.length === 0) continue;

    // Calculate exact min/max for POSITION accessor
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < b.positions.length; i += 3) {
      for (let axis = 0; axis < 3; axis++) {
        const v = b.positions[i + axis];
        if (v < min[axis]) min[axis] = v;
        if (v > max[axis]) max[axis] = v;
      }
    }

    const posBuf = Buffer.from(new Float32Array(b.positions).buffer);
    const normBuf = Buffer.from(new Float32Array(b.normals).buffer);
    const idxBuf = Buffer.from(new Uint16Array(b.indices).buffer);

    // Pad index buffer to 4-byte boundary
    const idxPad = (4 - (idxBuf.length % 4)) % 4;
    const idxPadded = idxPad ? Buffer.concat([idxBuf, Buffer.alloc(idxPad)]) : idxBuf;

    const posViewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: posBuf.length,
      target: 34962, // ARRAY_BUFFER
    });
    const posAccessorIndex = accessors.length;
    accessors.push({
      bufferView: posViewIndex,
      componentType: 5126, // FLOAT
      count: b.positions.length / 3,
      type: "VEC3",
      min: min.map((n) => Number(n.toFixed(6))),
      max: max.map((n) => Number(n.toFixed(6))),
    });
    binChunks.push(posBuf);
    byteOffset += posBuf.length;

    const normViewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: normBuf.length,
      target: 34962, // ARRAY_BUFFER
    });
    const normAccessorIndex = accessors.length;
    accessors.push({
      bufferView: normViewIndex,
      componentType: 5126, // FLOAT
      count: b.normals.length / 3,
      type: "VEC3",
    });
    binChunks.push(normBuf);
    byteOffset += normBuf.length;

    const idxViewIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: idxBuf.length,
      target: 34963, // ELEMENT_ARRAY_BUFFER
    });
    const idxAccessorIndex = accessors.length;
    accessors.push({
      bufferView: idxViewIndex,
      componentType: 5123, // UNSIGNED_SHORT
      count: b.indices.length,
      type: "SCALAR",
    });
    binChunks.push(idxPadded);
    byteOffset += idxPadded.length;

    primitives.push({
      attributes: {
        POSITION: posAccessorIndex,
        NORMAL: normAccessorIndex,
      },
      indices: idxAccessorIndex,
      material: matIdx,
    });
  }

  const binBuffer = Buffer.concat(binChunks);

  const gltf = {
    asset: {
      version: "2.0",
      generator: "shkaf-primerka model generator",
    },
    scene: 0,
    scenes: [{ name: "WardrobeScene", nodes: [0] }],
    nodes: [{ name: "Wardrobe_Nut_180x240x60", mesh: 0 }],
    meshes: [{ name: "WardrobeMesh", primitives }],
    materials: MATERIALS.map((m) => ({
      name: m.name,
      pbrMetallicRoughness: {
        baseColorFactor: m.baseColorFactor,
        metallicFactor: m.metallicFactor,
        roughnessFactor: m.roughnessFactor,
      },
    })),
    buffers: [{ byteLength: binBuffer.length }],
    bufferViews,
    accessors,
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), "utf8");
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]); // space padding per glTF spec
  }

  const totalLength = 12 + 8 + jsonBuf.length + 8 + binBuffer.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // "glTF"
  header.writeUInt32LE(2, 4); // version 2
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // "JSON"

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuffer.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // "BIN\0"

  return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuffer]);
}

function formatTuple3(arr) {
  return `(${arr.map((n) => Number(n.toFixed(4))).join(", ")})`;
}

function buildUsda(parts) {
  const lines = [
    "#usda 1.0",
    "(",
    '    defaultPrim = "Wardrobe"',
    "    metersPerUnit = 1",
    '    upAxis = "Y"',
    ")",
    "",
    'def Xform "Wardrobe"',
    "{",
    '    def Scope "Materials"',
    "    {",
  ];

  for (const m of MATERIALS) {
    lines.push(
      `        def Material "${m.name}"`,
      "        {",
      `            token outputs:surface.connect = </Wardrobe/Materials/${m.name}/PreviewSurface.outputs:surface>`,
      `            def Shader "PreviewSurface"`,
      "            {",
      '                uniform token info:id = "UsdPreviewSurface"',
      `                color3f inputs:diffuseColor = ${formatTuple3(m.linearColor)}`,
      `                float inputs:metallic = ${m.metallicFactor}`,
      `                float inputs:roughness = ${m.roughnessFactor}`,
      "                token outputs:surface",
      "            }",
      "        }"
    );
  }

  lines.push("    }", "");

  for (const part of parts) {
    const matName = MATERIALS[part.materialIndex].name;
    const [x0, y0, z0, x1, y1, z1] = part.bounds;
    const pts = [];
    for (let i = 0; i < part.geom.positions.length; i += 3) {
      pts.push(
        `(${part.geom.positions[i].toFixed(4)}, ${part.geom.positions[i + 1].toFixed(4)}, ${part.geom.positions[i + 2].toFixed(4)})`
      );
    }
    const norms = [];
    for (let i = 0; i < part.geom.normals.length; i += 3) {
      norms.push(
        `(${part.geom.normals[i]}, ${part.geom.normals[i + 1]}, ${part.geom.normals[i + 2]})`
      );
    }
    const faceCounts = new Array(12).fill(3).join(", ");
    const indices = part.geom.indices.join(", ");

    lines.push(
      `    def Mesh "${part.name}" (`,
      '        prepend apiSchemas = ["MaterialBindingAPI"]',
      "    )",
      "    {",
      `        float3[] extent = [(${x0.toFixed(4)}, ${y0.toFixed(4)}, ${z0.toFixed(4)}), (${x1.toFixed(4)}, ${y1.toFixed(4)}, ${z1.toFixed(4)})]`,
      `        int[] faceVertexCounts = [${faceCounts}]`,
      `        int[] faceVertexIndices = [${indices}]`,
      `        rel material:binding = </Wardrobe/Materials/${matName}>`,
      `        normal3f[] normals = [${norms.join(", ")}] (`,
      '            interpolation = "vertex"',
      "        )",
      `        point3f[] points = [${pts.join(", ")}]`,
      '        uniform token subdivisionScheme = "none"',
      "    }",
      ""
    );
  }

  lines.push("}", "");
  return Buffer.from(lines.join("\n"), "utf8");
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildUsdz(usdaBuffer, entryName = "wardrobe.usda") {
  const nameBuf = Buffer.from(entryName, "utf8");
  const crc = crc32(usdaBuffer);
  const size = usdaBuffer.length;

  // USDZ spec requires file data start offset to be a multiple of 64 bytes.
  // Also keep TLV extra field >= 4 bytes if non-zero so strict ZIP readers parse cleanly.
  const baseHeaderLen = 30 + nameBuf.length;
  let extraLen = (64 - (baseHeaderLen % 64)) % 64;
  if (extraLen > 0 && extraLen < 4) {
    extraLen += 64;
  }

  const extraBuf = Buffer.alloc(extraLen);
  if (extraLen >= 4) {
    extraBuf.writeUInt16LE(0x1986, 0); // USDZ alignment extra field tag
    extraBuf.writeUInt16LE(extraLen - 4, 2);
  }

  // Local file header (30 bytes)
  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(0x04034b50, 0); // local header signature
  localHeader.writeUInt16LE(20, 4); // version needed to extract
  localHeader.writeUInt16LE(0, 6); // general purpose bit flag
  localHeader.writeUInt16LE(0, 8); // compression method: 0 (STORE, uncompressed)
  localHeader.writeUInt16LE(0, 10); // mod time
  localHeader.writeUInt16LE(0x5421, 12); // mod date
  localHeader.writeUInt32LE(crc, 14);
  localHeader.writeUInt32LE(size, 18); // compressed size
  localHeader.writeUInt32LE(size, 22); // uncompressed size
  localHeader.writeUInt16LE(nameBuf.length, 26);
  localHeader.writeUInt16LE(extraBuf.length, 28);

  const centralDirOffset = localHeader.length + nameBuf.length + extraBuf.length + size;

  // Central directory header (46 bytes)
  const cdHeader = Buffer.alloc(46);
  cdHeader.writeUInt32LE(0x02014b50, 0); // central file header signature
  cdHeader.writeUInt16LE(20, 4); // version made by
  cdHeader.writeUInt16LE(20, 6); // version needed to extract
  cdHeader.writeUInt16LE(0, 8); // flags
  cdHeader.writeUInt16LE(0, 10); // compression method: 0 (STORE)
  cdHeader.writeUInt16LE(0, 12); // mod time
  cdHeader.writeUInt16LE(0x5421, 14); // mod date
  cdHeader.writeUInt32LE(crc, 16);
  cdHeader.writeUInt32LE(size, 20);
  cdHeader.writeUInt32LE(size, 24);
  cdHeader.writeUInt16LE(nameBuf.length, 28);
  cdHeader.writeUInt16LE(0, 30); // extra field len
  cdHeader.writeUInt16LE(0, 32); // file comment len
  cdHeader.writeUInt16LE(0, 34); // disk number start
  cdHeader.writeUInt16LE(0, 36); // internal attrs
  cdHeader.writeUInt32LE(0, 38); // external attrs
  cdHeader.writeUInt32LE(0, 42); // relative offset of local header

  const centralDirSize = cdHeader.length + nameBuf.length;

  // End of central directory record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8); // entries on disk
  eocd.writeUInt16LE(1, 10); // total entries
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(centralDirOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localHeader, nameBuf, extraBuf, usdaBuffer, cdHeader, nameBuf, eocd]);
}

function validateGlb(glbBuf) {
  const magic = glbBuf.readUInt32LE(0);
  const version = glbBuf.readUInt32LE(4);
  const length = glbBuf.readUInt32LE(8);
  if (magic !== 0x46546c67 || version !== 2 || length !== glbBuf.length) {
    throw new Error("Invalid GLB header");
  }

  const jsonLen = glbBuf.readUInt32LE(12);
  const jsonType = glbBuf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a) {
    throw new Error("Invalid GLB JSON chunk");
  }

  const gltf = JSON.parse(glbBuf.subarray(20, 20 + jsonLen).toString("utf8"));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const acc of gltf.accessors) {
    if (acc.min && acc.max) {
      for (let a = 0; a < 3; a++) {
        if (acc.min[a] < min[a]) min[a] = acc.min[a];
        if (acc.max[a] > max[a]) max[a] = acc.max[a];
      }
    }
  }

  const dims = [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map((d) =>
    Number(d.toFixed(4))
  );
  if (dims[0] !== 1.8 || dims[1] !== 2.4 || dims[2] !== 0.6) {
    throw new Error(`Unexpected GLB dimensions: ${dims.join(" x ")} m`);
  }
  return { byteLength: glbBuf.length, dimensionsMeters: dims, min, max };
}

function validateUsdz(usdzBuf) {
  const sig = usdzBuf.readUInt32LE(0);
  const method = usdzBuf.readUInt16LE(8);
  const nameLen = usdzBuf.readUInt16LE(26);
  const extraLen = usdzBuf.readUInt16LE(28);
  const dataOffset = 30 + nameLen + extraLen;
  const size = usdzBuf.readUInt32LE(18);

  if (sig !== 0x04034b50) throw new Error("Invalid USDZ ZIP signature");
  if (method !== 0) throw new Error("USDZ entry must be uncompressed (method 0)");
  if (dataOffset % 64 !== 0) {
    throw new Error(`USDZ entry data offset ${dataOffset} is not 64-byte aligned`);
  }

  const head = usdzBuf.subarray(dataOffset, dataOffset + Math.min(size, 64)).toString("utf8");
  if (!head.startsWith("#usda 1.0")) {
    throw new Error("USDZ payload does not start with #usda 1.0");
  }

  return { byteLength: usdzBuf.length, dataOffset, payloadSize: size };
}

function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const parts = buildWardrobeParts();

  const glbBuf = buildGlb(parts);
  const glbPath = path.join(outDir, "wardrobe.glb");
  fs.writeFileSync(glbPath, glbBuf);
  const glbReport = validateGlb(glbBuf);

  const usdaBuf = buildUsda(parts);
  const usdzBuf = buildUsdz(usdaBuf, "wardrobe.usda");
  const usdzPath = path.join(outDir, "wardrobe.usdz");
  fs.writeFileSync(usdzPath, usdzBuf);
  const usdzReport = validateUsdz(usdzBuf);

  console.log("Generated and verified 3D models:");
  console.log(" - GLB :", glbPath, glbReport);
  console.log(" - USDZ:", usdzPath, usdzReport);
}

main();
