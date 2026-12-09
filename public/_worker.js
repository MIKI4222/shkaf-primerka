// Cloudflare Pages "advanced mode" worker.
// Generates a real-size 3D wardrobe on demand for the phone's native AR viewers:
//   /ar/m/<model>/<W>x<H>x<D>.glb   -> Android (Google Scene Viewer)
//   /ar/m/<model>/<W>x<H>x<D>.usdz  -> iPhone  (AR Quick Look)
// W/H/D are centimetres. Everything else is served as a normal static asset.

const MODELS = ["shk276", "ledger", "nightstand", "kupe", "walnut", "loft", "cream", "oak", "graphite"];

const CARCASS_SRGB = {
  kupe: [171, 163, 156],
  walnut: [72, 44, 24],
  loft: [44, 33, 26],
  cream: [214, 203, 187],
  oak: [190, 156, 112],
  graphite: [44, 47, 53],
};

const LIMITS = { w: [30, 300], h: [30, 300], d: [25, 100] };

const encoder = new TextEncoder();

function srgbToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function parseArPath(pathname) {
  const m = /^\/ar\/m\/([a-z0-9]+)\/(\d{2,3})x(\d{2,3})x(\d{2,3})\.(glb|usdz)$/.exec(pathname);
  if (!m) return null;
  const model = m[1];
  if (!MODELS.includes(model)) return null;
  const w = Number(m[2]);
  const h = Number(m[3]);
  const d = Number(m[4]);
  if (w < LIMITS.w[0] || w > LIMITS.w[1]) return null;
  if (h < LIMITS.h[0] || h > LIMITS.h[1]) return null;
  if (d < LIMITS.d[0] || d > LIMITS.d[1]) return null;
  return { model, w, h, d, format: m[5] };
}

function concatBytes(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function padTo(bytes, multiple, fill = 0) {
  const pad = (multiple - (bytes.length % multiple)) % multiple;
  if (!pad) return bytes;
  const out = new Uint8Array(bytes.length + pad);
  out.set(bytes, 0);
  if (fill) out.fill(fill, bytes.length);
  return out;
}

function f32(arr) {
  return new Uint8Array(new Float32Array(arr).buffer);
}

function u16(arr) {
  return new Uint8Array(new Uint16Array(arr).buffer);
}

// Box faces, each counter-clockwise seen from outside: +Z, -Z, +X, -X, +Y, -Y
function boxGeometry(x0, y0, z0, x1, y1, z1) {
  const positions = [
    x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1,
    x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0,
    x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1,
    x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0,
    x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0,
    x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1,
  ];
  const normals = [
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
    1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
    0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
    0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0,
  ];
  const indices = [];
  const uvsGltf = [];
  const uvsUsd = [];
  for (let face = 0; face < 6; face++) {
    const b = face * 4;
    indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
    uvsGltf.push(0, 1, 1, 1, 1, 0, 0, 0);
    uvsUsd.push(0, 0, 1, 0, 1, 1, 0, 1);
  }
  return { positions, normals, indices, uvsGltf, uvsUsd };
}

function dimsMeters(spec) {
  return { W: spec.w / 100, H: spec.h / 100, D: spec.d / 100 };
}

// Physically-based materials for the architectural 3D sliding wardrobe ("kupe").
const KUPE_MATERIALS = {
  carcass: {
    name: "CashmereCarcass",
    srgb: [173, 164, 155],
    metallic: 0.0,
    roughness: 0.52,
    clearcoat: 0.06,
    clearcoatRoughness: 0.35,
    texKey: "carcass",
    file: "carcass.png",
  },
  plinth: {
    name: "RecessedPlinth",
    srgb: [74, 68, 62],
    metallic: 0.0,
    roughness: 0.7,
    clearcoat: 0.0,
    clearcoatRoughness: 0.5,
  },
  recess: {
    name: "InnerShadow",
    srgb: [23, 21, 19],
    metallic: 0.0,
    roughness: 0.92,
    clearcoat: 0.0,
    clearcoatRoughness: 0.9,
  },
  aluminum: {
    name: "BrushedAluminum",
    srgb: [204, 200, 194],
    metallic: 0.88,
    roughness: 0.25,
    clearcoat: 0.18,
    clearcoatRoughness: 0.2,
    texKey: "aluminum",
    file: "aluminum.png",
  },
  glossDoor: {
    name: "CashmereLacobel",
    srgb: [196, 188, 179],
    metallic: 0.03,
    roughness: 0.16,
    clearcoat: 0.92,
    clearcoatRoughness: 0.06,
    texKey: "door",
    file: "door.png",
  },
  mirror: {
    name: "SilverMirror",
    srgb: [220, 226, 230],
    metallic: 0.96,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
  },
};

// Generates millimeter-accurate 3D boxes grouped by material for the sliding wardrobe.
export function buildKupeParts(W, H, D) {
  const x0 = -W / 2;
  const x1 = W / 2;
  const z0 = -D / 2;
  const z1 = D / 2;

  const sideT = 0.024;
  const topT = 0.026;
  const plinthH = 0.068;
  const bottomT = 0.022;
  const doorZoneD = Math.min(0.088, D * 0.28);
  const innerBackZ = z1 - doorZoneD;

  const openX0 = x0 + sideT;
  const openX1 = x1 - sideT;
  const openW = openX1 - openX0;
  const openY0 = plinthH + bottomT;
  const openY1 = H - topT;

  const groups = {
    carcass: [],
    plinth: [],
    recess: [],
    aluminum: [],
    glossDoor: [],
    mirror: [],
  };
  const add = (mat, ax0, ay0, az0, ax1, ay1, az1) => {
    groups[mat].push([ax0, ay0, az0, ax1, ay1, az1]);
  };

  // Outer structural carcass (spans exact outer bounds [-W/2, 0, -D/2]..[W/2, H, D/2])
  add("carcass", x0, 0, z0, openX0, H, z1);
  add("carcass", openX1, 0, z0, x1, H, z1);
  add("carcass", openX0, openY1, z0, openX1, H, z1);
  add("carcass", openX0, plinthH, z0, openX1, openY0, z1);
  add("carcass", openX0, openY0, z0, openX1, openY1, innerBackZ);

  // Recessed floor plinth (creates authentic shadow gap at floor)
  add("plinth", openX0, 0, z0, openX1, plinthH, z1 - 0.024);

  // Dark interior recess plane behind sliding doors
  add("recess", openX0 + 0.002, openY0 + 0.002, innerBackZ, openX1 - 0.002, openY1 - 0.002, innerBackZ + 0.004);

  // Top & bottom double-track anodized aluminum rails
  add("aluminum", openX0, openY1 - 0.038, z1 - 0.068, openX1, openY1, z1 - 0.004);
  add("aluminum", openX0, openY1 - 0.042, z1 - 0.01, openX1, openY1, z1 - 0.002);
  add("aluminum", openX0, openY0, z1 - 0.066, openX1, openY0 + 0.012, z1 - 0.005);
  add("aluminum", openX0, openY0 + 0.012, z1 - 0.024, openX1, openY0 + 0.017, z1 - 0.016);
  add("aluminum", openX0, openY0 + 0.012, z1 - 0.056, openX1, openY0 + 0.017, z1 - 0.048);

  // 3 staggered sliding doors: outer 2 on back rail, center mirror door 3 cm forward on front rail
  const doorY0 = openY0 + 0.015;
  const doorY1 = openY1 - 0.036;
  const doorH = doorY1 - doorY0;
  const overlap = 0.024;
  const doorW = (openW + 2 * overlap) / 3;
  const stileW = 0.026;
  const railH = 0.026;

  const doors = [
    { dx0: openX0 + 0.002, dx1: openX0 + doorW, zCenter: z1 - 0.052, isCenter: false },
    { dx0: openX0 + doorW - overlap, dx1: openX0 + 2 * doorW - overlap, zCenter: z1 - 0.022, isCenter: true },
    { dx0: openX1 - doorW, dx1: openX1 - 0.002, zCenter: z1 - 0.052, isCenter: false },
  ];

  for (const d of doors) {
    const dz0 = d.zCenter - 0.01;
    const dz1 = d.zCenter + 0.01;

    // 4-sided aluminum perimeter frame + 2-step chamfered ergonomic C-handle lips
    add("aluminum", d.dx0, doorY0, dz0, d.dx0 + stileW, doorY1, dz1);
    add("aluminum", d.dx1 - stileW, doorY0, dz0, d.dx1, doorY1, dz1);
    add("aluminum", d.dx0, doorY0, dz1, d.dx0 + 0.014, doorY1, dz1 + 0.004);
    add("aluminum", d.dx0 + 0.002, doorY0, dz1 + 0.004, d.dx0 + 0.01, doorY1, dz1 + 0.007);
    add("aluminum", d.dx1 - 0.014, doorY0, dz1, d.dx1, doorY1, dz1 + 0.004);
    add("aluminum", d.dx1 - 0.01, doorY0, dz1 + 0.004, d.dx1 - 0.002, doorY1, dz1 + 0.007);
    add("aluminum", d.dx0 + stileW, doorY1 - railH, dz0 + 0.002, d.dx1 - stileW, doorY1, dz1 - 0.001);
    add("aluminum", d.dx0 + stileW, doorY0, dz0 + 0.002, d.dx1 - stileW, doorY0 + railH, dz1 - 0.001);
    // Subtle dark brush dust-seal / shadow groove on outer vertical stile edges
    add("recess", d.dx0 - 0.002, doorY0, dz0 + 0.002, d.dx0, doorY1, dz1 - 0.002);
    add("recess", d.dx1, doorY0, dz0 + 0.002, d.dx1 + 0.002, doorY1, dz1 - 0.002);

    if (d.isCenter) {
      // Full-height silvered mirror panel
      add("mirror", d.dx0 + stileW, doorY0 + railH, dz0 + 0.005, d.dx1 - stileW, doorY1 - railH, dz1 - 0.004);
    } else {
      // Satin-gloss cashmere Lacobel glass with 2 slim horizontal aluminum divider trims
      add("glossDoor", d.dx0 + stileW, doorY0 + railH, dz0 + 0.005, d.dx1 - stileW, doorY1 - railH, dz1 - 0.004);
      const div1Y = doorY0 + doorH * 0.22;
      const div2Y = doorY0 + doorH * 0.78;
      add("aluminum", d.dx0 + stileW, div1Y - 0.004, dz0 + 0.004, d.dx1 - stileW, div1Y + 0.004, dz1 - 0.001);
      add("aluminum", d.dx0 + stileW, div2Y - 0.004, dz0 + 0.004, d.dx1 - stileW, div2Y + 0.004, dz1 - 0.001);
    }
  }

  return groups;
}

function mergeBoxes(boxes) {
  const positions = [];
  const normals = [];
  const uvsGltf = [];
  const indices = [];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let vertBase = 0;

  for (const [ax0, ay0, az0, ax1, ay1, az1] of boxes) {
    const g = boxGeometry(ax0, ay0, az0, ax1, ay1, az1);
    for (let i = 0; i < g.positions.length; i += 3) {
      const px = g.positions[i];
      const py = g.positions[i + 1];
      const pz = g.positions[i + 2];
      positions.push(px, py, pz);
      if (px < min[0]) min[0] = px;
      if (py < min[1]) min[1] = py;
      if (pz < min[2]) min[2] = pz;
      if (px > max[0]) max[0] = px;
      if (py > max[1]) max[1] = py;
      if (pz > max[2]) max[2] = pz;
    }
    for (let i = 0; i < g.normals.length; i++) normals.push(g.normals[i]);
    for (let i = 0; i < g.uvsGltf.length; i++) uvsGltf.push(g.uvsGltf[i]);
    for (let i = 0; i < g.indices.length; i++) indices.push(vertBase + g.indices[i]);
    vertBase += 24;
  }

  return { positions, normals, uvsGltf, indices, min, max };
}

function isKupeTexMap(input) {
  return Boolean(input && typeof input === "object" && !(input instanceof Uint8Array) && input.door && input.carcass && input.aluminum);
}

function buildKupeGlb(spec, texMap) {
  const { W, H, D } = dimsMeters(spec);
  const groups = buildKupeParts(W, H, D);
  const matKeys = Object.keys(KUPE_MATERIALS);
  const hasTex = isKupeTexMap(texMap);

  const bufferViews = [];
  const bins = [];
  let offset = 0;
  const addView = (bytes, target) => {
    const padded = padTo(bytes, 4);
    const view = { buffer: 0, byteOffset: offset, byteLength: bytes.length };
    if (target) view.target = target;
    bufferViews.push(view);
    bins.push(padded);
    offset += padded.length;
    return bufferViews.length - 1;
  };

  const primitives = [];
  const materials = [];
  const accessors = [];
  const images = [];
  const textures = [];
  const texIndexByKey = {};

  if (hasTex) {
    for (const tk of ["carcass", "aluminum", "door"]) {
      const imgView = addView(texMap[tk], undefined);
      const imgIdx = images.length;
      images.push({ bufferView: imgView, mimeType: "image/png" });
      texIndexByKey[tk] = textures.length;
      textures.push({ sampler: 0, source: imgIdx });
    }
  }

  matKeys.forEach((key, matIndex) => {
    const matDef = KUPE_MATERIALS[key];
    const useTex = hasTex && matDef.texKey && texIndexByKey[matDef.texKey] !== undefined;
    const [r, g, b] = matDef.srgb.map(srgbToLinear);
    const pbr = useTex
      ? {
          baseColorTexture: { index: texIndexByKey[matDef.texKey] },
          metallicFactor: matDef.metallic,
          roughnessFactor: matDef.roughness,
        }
      : {
          baseColorFactor: [r, g, b, 1],
          metallicFactor: matDef.metallic,
          roughnessFactor: matDef.roughness,
        };
    materials.push({ name: matDef.name, pbrMetallicRoughness: pbr });

    const merged = mergeBoxes(groups[key]);
    const posView = addView(f32(merged.positions), 34962);
    const normView = addView(f32(merged.normals), 34962);
    const idxView = addView(u16(merged.indices), 34963);

    const posAcc = accessors.length;
    accessors.push({
      bufferView: posView,
      componentType: 5126,
      count: merged.positions.length / 3,
      type: "VEC3",
      min: merged.min,
      max: merged.max,
    });
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normView,
      componentType: 5126,
      count: merged.normals.length / 3,
      type: "VEC3",
    });

    const attrs = { POSITION: posAcc, NORMAL: normAcc };
    if (useTex) {
      const uvView = addView(f32(merged.uvsGltf), 34962);
      const uvAcc = accessors.length;
      accessors.push({
        bufferView: uvView,
        componentType: 5126,
        count: merged.uvsGltf.length / 2,
        type: "VEC2",
      });
      attrs.TEXCOORD_0 = uvAcc;
    }

    const idxAcc = accessors.length;
    accessors.push({
      bufferView: idxView,
      componentType: 5123,
      count: merged.indices.length,
      type: "SCALAR",
    });

    primitives.push({
      attributes: attrs,
      indices: idxAcc,
      material: matIndex,
    });
  });

  const bin = concatBytes(bins);
  const gltf = {
    asset: { version: "2.0", generator: "shkaf-primerka AR worker (PBR 3D)" },
    scene: 0,
    scenes: [{ name: "Scene", nodes: [0] }],
    nodes: [{ name: `Wardrobe_kupe_${spec.w}x${spec.h}x${spec.d}`, mesh: 0 }],
    meshes: [{ name: "SlidingWardrobe3D", primitives }],
    materials,
    buffers: [{ byteLength: bin.length }],
    bufferViews,
    accessors,
  };
  if (hasTex) {
    gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
    gltf.images = images;
    gltf.textures = textures;
  }

  const json = padTo(encoder.encode(JSON.stringify(gltf)), 4, 0x20);
  const total = 12 + 8 + json.length + 8 + bin.length;
  const head = new DataView(new ArrayBuffer(12 + 8));
  head.setUint32(0, 0x46546c67, true);
  head.setUint32(4, 2, true);
  head.setUint32(8, total, true);
  head.setUint32(12, json.length, true);
  head.setUint32(16, 0x4e4f534a, true);
  const binHead = new DataView(new ArrayBuffer(8));
  binHead.setUint32(0, bin.length, true);
  binHead.setUint32(4, 0x004e4942, true);
  return concatBytes([new Uint8Array(head.buffer), json, new Uint8Array(binHead.buffer), bin]);
}

export function buildGlb(spec, pngOrTexMap) {
  if (spec.model === "kupe") {
    return buildKupeGlb(spec, pngOrTexMap);
  }
  const png = pngOrTexMap;
  const { W, H, D } = dimsMeters(spec);
  const x0 = -W / 2;
  const x1 = W / 2;
  const z0 = -D / 2;
  const z1 = D / 2;
  const carcass = boxGeometry(x0, 0, z0, x1, H, z1);
  const zf = z1 + 0.0008;

  const bufferViews = [];
  const bins = [];
  let offset = 0;
  const addView = (bytes, target) => {
    const padded = padTo(bytes, 4);
    const view = { buffer: 0, byteOffset: offset, byteLength: bytes.length };
    if (target) view.target = target;
    bufferViews.push(view);
    bins.push(padded);
    offset += padded.length;
    return bufferViews.length - 1;
  };

  const cPos = addView(f32(carcass.positions), 34962);
  const cNorm = addView(f32(carcass.normals), 34962);
  const cIdx = addView(u16(carcass.indices), 34963);
  const fPos = addView(f32([x0, 0, zf, x1, 0, zf, x1, H, zf, x0, H, zf]), 34962);
  const fNorm = addView(f32([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 34962);
  const fUv = addView(f32([0, 1, 1, 1, 1, 0, 0, 0]), 34962);
  const fIdx = addView(u16([0, 1, 2, 0, 2, 3]), 34963);
  const imgView = addView(png, undefined);
  const bin = concatBytes(bins);

  const [r, g, b] = CARCASS_SRGB[spec.model].map(srgbToLinear);
  const gltf = {
    asset: { version: "2.0", generator: "shkaf-primerka AR worker" },
    scene: 0,
    scenes: [{ name: "Scene", nodes: [0] }],
    nodes: [{ name: `Wardrobe_${spec.model}_${spec.w}x${spec.h}x${spec.d}`, mesh: 0 }],
    meshes: [
      {
        name: "Wardrobe",
        primitives: [
          { attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 },
          { attributes: { POSITION: 3, NORMAL: 4, TEXCOORD_0: 5 }, indices: 6, material: 1 },
        ],
      },
    ],
    materials: [
      {
        name: "Carcass",
        pbrMetallicRoughness: { baseColorFactor: [r, g, b, 1], metallicFactor: 0, roughnessFactor: 0.7 },
      },
      {
        name: "Facade",
        pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0.03, roughnessFactor: 0.58 },
      },
    ],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }],
    images: [{ bufferView: imgView, mimeType: "image/png" }],
    textures: [{ sampler: 0, source: 0 }],
    buffers: [{ byteLength: bin.length }],
    bufferViews,
    accessors: [
      { bufferView: cPos, componentType: 5126, count: 24, type: "VEC3", min: [x0, 0, z0], max: [x1, H, z1] },
      { bufferView: cNorm, componentType: 5126, count: 24, type: "VEC3" },
      { bufferView: cIdx, componentType: 5123, count: 36, type: "SCALAR" },
      { bufferView: fPos, componentType: 5126, count: 4, type: "VEC3", min: [x0, 0, zf], max: [x1, H, zf] },
      { bufferView: fNorm, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: fUv, componentType: 5126, count: 4, type: "VEC2" },
      { bufferView: fIdx, componentType: 5123, count: 6, type: "SCALAR" },
    ],
  };

  const json = padTo(encoder.encode(JSON.stringify(gltf)), 4, 0x20);
  const total = 12 + 8 + json.length + 8 + bin.length;
  const head = new DataView(new ArrayBuffer(12 + 8));
  head.setUint32(0, 0x46546c67, true);
  head.setUint32(4, 2, true);
  head.setUint32(8, total, true);
  head.setUint32(12, json.length, true);
  head.setUint32(16, 0x4e4f534a, true);
  const binHead = new DataView(new ArrayBuffer(8));
  binHead.setUint32(0, bin.length, true);
  binHead.setUint32(4, 0x004e4942, true);
  return concatBytes([new Uint8Array(head.buffer), json, new Uint8Array(binHead.buffer), bin]);
}

const n4 = (v) => Number(v.toFixed(4));
const tuple = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(`(${arr.slice(i, i + size).map(n4).join(", ")})`);
  }
  return out.join(", ");
};

function buildKupeUsda(spec, hasTextures = false) {
  const { W, H, D } = dimsMeters(spec);
  const groups = buildKupeParts(W, H, D);
  const matKeys = Object.keys(KUPE_MATERIALS);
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

  for (const key of matKeys) {
    const matDef = KUPE_MATERIALS[key];
    const useTex = hasTextures && Boolean(matDef.file);
    const boxes = groups[key];
    const positions = [];
    const normals = [];
    const uvs = [];
    const counts = [];
    const indices = [];
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    let vBase = 0;

    for (const [ax0, ay0, az0, ax1, ay1, az1] of boxes) {
      const g = boxGeometry(ax0, ay0, az0, ax1, ay1, az1);
      for (let i = 0; i < g.positions.length; i += 3) {
        const px = g.positions[i];
        const py = g.positions[i + 1];
        const pz = g.positions[i + 2];
        positions.push(px, py, pz);
        if (px < min[0]) min[0] = px;
        if (py < min[1]) min[1] = py;
        if (pz < min[2]) min[2] = pz;
        if (px > max[0]) max[0] = px;
        if (py > max[1]) max[1] = py;
        if (pz > max[2]) max[2] = pz;
      }
      for (let i = 0; i < g.normals.length; i++) normals.push(g.normals[i]);
      if (useTex) {
        for (let i = 0; i < g.uvsUsd.length; i++) uvs.push(g.uvsUsd[i]);
      }
      for (let f = 0; f < 6; f++) {
        counts.push(4);
        const b = vBase + f * 4;
        indices.push(b, b + 1, b + 2, b + 3);
      }
      vBase += 24;
    }

    lines.push(
      `    def Mesh "${matDef.name}"`,
      "    {",
      `        float3[] extent = [(${n4(min[0])}, ${n4(min[1])}, ${n4(min[2])}), (${n4(max[0])}, ${n4(max[1])}, ${n4(max[2])})]`,
      `        int[] faceVertexCounts = [${counts.join(", ")}]`,
      `        int[] faceVertexIndices = [${indices.join(", ")}]`,
      `        point3f[] points = [${tuple(positions, 3)}]`,
      `        normal3f[] normals = [${tuple(normals, 3)}] (`,
      '            interpolation = "vertex"',
      "        )"
    );
    if (useTex) {
      lines.push(
        `        texCoord2f[] primvars:st = [${tuple(uvs, 2)}] (`,
        '            interpolation = "vertex"',
        "        )"
      );
    }
    lines.push(
      '        uniform token subdivisionScheme = "none"',
      `        rel material:binding = </Wardrobe/Materials/${matDef.name}Mat>`,
      "    }",
      ""
    );
  }

  lines.push('    def Scope "Materials"', "    {");
  for (const key of matKeys) {
    const matDef = KUPE_MATERIALS[key];
    const useTex = hasTextures && Boolean(matDef.file);
    const [r, g, b] = matDef.srgb.map((c) => n4(srgbToLinear(c)));
    lines.push(
      `        def Material "${matDef.name}Mat"`,
      "        {",
      `            token outputs:surface.connect = </Wardrobe/Materials/${matDef.name}Mat/PBR.outputs:surface>`,
      '            def Shader "PBR"',
      "            {",
      '                uniform token info:id = "UsdPreviewSurface"',
      useTex
        ? `                color3f inputs:diffuseColor.connect = </Wardrobe/Materials/${matDef.name}Mat/Tex.outputs:rgb>`
        : `                color3f inputs:diffuseColor = (${r}, ${g}, ${b})`,
      `                float inputs:metallic = ${matDef.metallic}`,
      `                float inputs:roughness = ${matDef.roughness}`,
      `                float inputs:clearcoat = ${matDef.clearcoat}`,
      `                float inputs:clearcoatRoughness = ${matDef.clearcoatRoughness}`,
      "                float inputs:ior = 1.5",
      "                token outputs:surface",
      "            }"
    );
    if (useTex) {
      lines.push(
        '            def Shader "Tex"',
        "            {",
        '                uniform token info:id = "UsdUVTexture"',
        `                asset inputs:file = @${matDef.file}@`,
        `                float2 inputs:st.connect = </Wardrobe/Materials/${matDef.name}Mat/UV.outputs:result>`,
        '                token inputs:sourceColorSpace = "sRGB"',
        '                token inputs:wrapS = "clamp"',
        '                token inputs:wrapT = "clamp"',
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
  }
  lines.push("    }", "}", "");
  return lines.join("\n");
}

export function buildUsda(spec, hasTextures = false) {
  if (spec.model === "kupe") {
    return buildKupeUsda(spec, hasTextures);
  }
  const { W, H, D } = dimsMeters(spec);
  const x0 = -W / 2;
  const x1 = W / 2;
  const z0 = -D / 2;
  const z1 = D / 2;
  const zf = z1 + 0.0008;
  const carcass = boxGeometry(x0, 0, z0, x1, H, z1);
  const [r, g, b] = CARCASS_SRGB[spec.model].map((c) => n4(c / 255));

  return [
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
    '    def Mesh "Carcass"',
    "    {",
    `        float3[] extent = [(${n4(x0)}, 0, ${n4(z0)}), (${n4(x1)}, ${n4(H)}, ${n4(z1)})]`,
    "        int[] faceVertexCounts = [4, 4, 4, 4, 4, 4]",
    "        int[] faceVertexIndices = [" + Array.from({ length: 24 }, (_, i) => i).join(", ") + "]",
    `        point3f[] points = [${tuple(carcass.positions, 3)}]`,
    `        normal3f[] normals = [${tuple(carcass.normals, 3)}] (`,
    '            interpolation = "vertex"',
    "        )",
    '        uniform token subdivisionScheme = "none"',
    "        rel material:binding = </Wardrobe/Materials/CarcassMat>",
    "    }",
    "",
    '    def Mesh "Facade"',
    "    {",
    `        float3[] extent = [(${n4(x0)}, 0, ${n4(zf)}), (${n4(x1)}, ${n4(H)}, ${n4(zf)})]`,
    "        int[] faceVertexCounts = [4]",
    "        int[] faceVertexIndices = [0, 1, 2, 3]",
    `        point3f[] points = [(${n4(x0)}, 0, ${n4(zf)}), (${n4(x1)}, 0, ${n4(zf)}), (${n4(x1)}, ${n4(H)}, ${n4(zf)}), (${n4(x0)}, ${n4(H)}, ${n4(zf)})]`,
    "        normal3f[] normals = [(0, 0, 1), (0, 0, 1), (0, 0, 1), (0, 0, 1)] (",
    '            interpolation = "vertex"',
    "        )",
    "        texCoord2f[] primvars:st = [(0, 0), (1, 0), (1, 1), (0, 1)] (",
    '            interpolation = "vertex"',
    "        )",
    '        uniform token subdivisionScheme = "none"',
    "        rel material:binding = </Wardrobe/Materials/FacadeMat>",
    "    }",
    "",
    '    def Scope "Materials"',
    "    {",
    '        def Material "CarcassMat"',
    "        {",
    "            token outputs:surface.connect = </Wardrobe/Materials/CarcassMat/PBR.outputs:surface>",
    '            def Shader "PBR"',
    "            {",
    '                uniform token info:id = "UsdPreviewSurface"',
    `                color3f inputs:diffuseColor = (${r}, ${g}, ${b})`,
    "                float inputs:roughness = 0.7",
    "                float inputs:metallic = 0",
    "                token outputs:surface",
    "            }",
    "        }",
    "",
    '        def Material "FacadeMat"',
    "        {",
    "            token outputs:surface.connect = </Wardrobe/Materials/FacadeMat/PBR.outputs:surface>",
    '            def Shader "PBR"',
    "            {",
    '                uniform token info:id = "UsdPreviewSurface"',
    "                color3f inputs:diffuseColor.connect = </Wardrobe/Materials/FacadeMat/Tex.outputs:rgb>",
    "                float inputs:roughness = 0.58",
    "                float inputs:metallic = 0",
    "                token outputs:surface",
    "            }",
    '            def Shader "Tex"',
    "            {",
    '                uniform token info:id = "UsdUVTexture"',
    "                asset inputs:file = @facade.png@",
    "                float2 inputs:st.connect = </Wardrobe/Materials/FacadeMat/UV.outputs:result>",
    '                token inputs:sourceColorSpace = "sRGB"',
    '                token inputs:wrapS = "clamp"',
    '                token inputs:wrapT = "clamp"',
    "                float3 outputs:rgb",
    "            }",
    '            def Shader "UV"',
    "            {",
    '                uniform token info:id = "UsdPrimvarReader_float2"',
    '                string inputs:varname = "st"',
    "                float2 outputs:result",
    "            }",
    "        }",
    "    }",
    "}",
    "",
  ].join("\n");
}

let crcTable = null;
export function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// USDZ = uncompressed zip whose file data starts on 64-byte boundaries.
export function buildUsdz(entries) {
  const parts = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const base = 30 + name.length;
    let pad = (64 - ((offset + base) % 64)) % 64;
    if (pad > 0 && pad < 4) pad += 64;
    const extra = new Uint8Array(pad);
    if (pad >= 4) {
      new DataView(extra.buffer).setUint16(0, 0x1986, true);
      new DataView(extra.buffer).setUint16(2, pad - 4, true);
    }

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, 0, true);
    local.setUint16(12, 0x21, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, entry.data.length, true);
    local.setUint32(22, entry.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, pad, true);

    parts.push(new Uint8Array(local.buffer), name, extra, entry.data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, 0, true);
    cd.setUint16(14, 0x21, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, entry.data.length, true);
    cd.setUint32(24, entry.data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint16(30, 0, true);
    cd.setUint16(32, 0, true);
    cd.setUint16(34, 0, true);
    cd.setUint16(36, 0, true);
    cd.setUint32(38, 0, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);

    offset += 30 + name.length + pad + entry.data.length;
  }

  const cdBytes = concatBytes(central);
  const eocd = new DataView(new ArrayBuffer(22));
  eocd.setUint32(0, 0x06054b50, true);
  eocd.setUint16(4, 0, true);
  eocd.setUint16(6, 0, true);
  eocd.setUint16(8, entries.length, true);
  eocd.setUint16(10, entries.length, true);
  eocd.setUint32(12, cdBytes.length, true);
  eocd.setUint32(16, offset, true);
  eocd.setUint16(20, 0, true);

  return concatBytes([...parts, cdBytes, new Uint8Array(eocd.buffer)]);
}

export function buildUsdzModel(spec, pngOrTexMap) {
  if (spec.model === "kupe") {
    if (isKupeTexMap(pngOrTexMap)) {
      return buildUsdz([
        { name: "wardrobe.usda", data: encoder.encode(buildUsda(spec, true)) },
        { name: "carcass.png", data: pngOrTexMap.carcass },
        { name: "aluminum.png", data: pngOrTexMap.aluminum },
        { name: "door.png", data: pngOrTexMap.door },
      ]);
    }
    return buildUsdz([{ name: "wardrobe.usda", data: encoder.encode(buildUsda(spec, false)) }]);
  }
  return buildUsdz([
    { name: "wardrobe.usda", data: encoder.encode(buildUsda(spec)) },
    { name: "facade.png", data: pngOrTexMap },
  ]);
}

const CORS = {
  "access-control-allow-origin": "*",
  "cache-control": "public, max-age=3600",
};

const EXTERNAL_GLB_BOUNDS = {
  shk276: {
    min: [-16108.505859375, -0.00004030765694551519, -540.8033453915415],
    size: [2195.23828125, 2354.7172016413674, 657.8603464712347],
    hideFloor: false,
  },
  ledger: {
    min: [-74.89471817048047, -9.387729856617423e-7, -52.67875086547852],
    size: [149.77488708496094, 200.09820650517923, 57.09046173095708],
    hideFloor: true,
  },
  nightstand: {
    min: [-0.9799909303148, -0.00028474105829904455, -0.9754688820454782],
    size: [1.9709491879191878, 2.219938492436859, 2.072599800377146],
    hideFloor: false,
  },
};

export function scaleExternalGlb(glbBytes, model, W, H, D) {
  const bounds = EXTERNAL_GLB_BOUNDS[model];
  if (!bounds) return glbBytes;

  const dv = new DataView(glbBytes.buffer, glbBytes.byteOffset, glbBytes.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) return glbBytes;
  const jsonLen = dv.getUint32(12, true);
  const jsonText = new TextDecoder().decode(glbBytes.subarray(20, 20 + jsonLen));
  const gltf = JSON.parse(jsonText);

  if (bounds.hideFloor && Array.isArray(gltf.nodes) && Array.isArray(gltf.meshes)) {
    const floorMeshIdx = gltf.meshes.findIndex((m) => /^floor$/i.test((m.name || "").trim()));
    if (floorMeshIdx >= 0) {
      for (const n of gltf.nodes) {
        if (n.mesh === floorMeshIdx) {
          delete n.mesh;
        }
      }
    }
  }

  const sx = W / bounds.size[0];
  const sy = H / bounds.size[1];
  const sz = D / bounds.size[2];
  const cx = bounds.min[0] + bounds.size[0] / 2;
  const minY = bounds.min[1];
  const cz = bounds.min[2] + bounds.size[2] / 2;
  const tx = -cx * sx;
  const ty = -minY * sy;
  const tz = -cz * sz;

  const scene = gltf.scenes[gltf.scene || 0];
  const origNodes = scene.nodes ? [...scene.nodes] : [];
  const wrapperIdx = gltf.nodes.length;
  gltf.nodes.push({
    name: `Scaled_${model}_${Math.round(W * 100)}x${Math.round(H * 100)}x${Math.round(D * 100)}`,
    children: origNodes,
    matrix: [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, tx, ty, tz, 1],
  });
  scene.nodes = [wrapperIdx];

  const newJson = padTo(encoder.encode(JSON.stringify(gltf)), 4, 0x20);
  const binChunk = glbBytes.subarray(20 + jsonLen);
  const total = 12 + 8 + newJson.length + binChunk.length;
  const head = new DataView(new ArrayBuffer(20));
  head.setUint32(0, 0x46546c67, true);
  head.setUint32(4, 2, true);
  head.setUint32(8, total, true);
  head.setUint32(12, newJson.length, true);
  head.setUint32(16, 0x4e4f534a, true);
  return concatBytes([new Uint8Array(head.buffer), newJson, binChunk]);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const spec = parseArPath(url.pathname);
    if (!spec) {
      return env.ASSETS.fetch(request);
    }

    if (spec.model === "shk276" || spec.model === "ledger" || spec.model === "nightstand") {
      const assetPath =
        spec.format === "glb"
          ? `/assets/${spec.model}/wardrobe.glb`
          : `/assets/${spec.model}/wardrobe.usdz`;
      const assetRes = await env.ASSETS.fetch(new URL(assetPath, url));
      if (!assetRes.ok) {
        return new Response("3D model not found", { status: 404 });
      }
      if (spec.format === "glb") {
        const raw = new Uint8Array(await assetRes.arrayBuffer());
        const { W, H, D } = dimsMeters(spec);
        return new Response(scaleExternalGlb(raw, spec.model, W, H, D), {
          headers: { ...CORS, "content-type": "model/gltf-binary" },
        });
      }
      return new Response(assetRes.body, {
        headers: { ...CORS, "content-type": "model/vnd.usdz+zip" },
      });
    }

    let payload = null;
    if (spec.model === "kupe") {
      const [doorRes, carcassRes, alumRes] = await Promise.all([
        env.ASSETS.fetch(new URL("/assets/kupe/door-lacobel.png", url)),
        env.ASSETS.fetch(new URL("/assets/kupe/carcass-laminate.png", url)),
        env.ASSETS.fetch(new URL("/assets/kupe/brushed-aluminum.png", url)),
      ]);
      if (doorRes.ok && carcassRes.ok && alumRes.ok) {
        payload = {
          door: new Uint8Array(await doorRes.arrayBuffer()),
          carcass: new Uint8Array(await carcassRes.arrayBuffer()),
          aluminum: new Uint8Array(await alumRes.arrayBuffer()),
        };
      }
    } else {
      const texRes = await env.ASSETS.fetch(new URL(`/assets/facade/${spec.model}.png`, url));
      if (!texRes.ok) {
        return new Response("facade texture not found", { status: 404 });
      }
      payload = new Uint8Array(await texRes.arrayBuffer());
    }

    if (spec.format === "glb") {
      return new Response(buildGlb(spec, payload), {
        headers: { ...CORS, "content-type": "model/gltf-binary" },
      });
    }
    return new Response(buildUsdzModel(spec, payload), {
      headers: { ...CORS, "content-type": "model/vnd.usdz+zip" },
    });
  },
};
