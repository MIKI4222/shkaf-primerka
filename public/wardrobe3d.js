import * as THREE from "./vendor/three.module.min.js";
import { GLTFLoader } from "./vendor/GLTFLoader.js";

const gltfLoader = new GLTFLoader();

export async function parseCustomGlbBuffer(arrayBuffer, fileName = "Своя модель") {
  const gltf = await new Promise((resolve, reject) => {
    gltfLoader.parse(arrayBuffer, "", resolve, reject);
  });

  const root = gltf.scene || (gltf.scenes && gltf.scenes[0]);
  if (!root) {
    throw new Error("GLB does not contain a 3D scene");
  }

  // Hide/discard stray flat floor-plane helper meshes exported by Sketchfab (e.g. "FLOOR")
  root.traverse((obj) => {
    if (obj.isMesh && /^floor$/i.test((obj.name || "").trim())) {
      obj.visible = false;
      if (obj.parent) obj.parent.remove(obj);
    }
  });

  root.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(root);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  if (rawSize.x <= 0 || rawSize.y <= 0 || rawSize.z <= 0) {
    throw new Error("GLB has empty geometry bounds");
  }

  // Auto-normalize millimetres (> 100) or centimetres (> 10) to metres
  const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);
  let unitScale = 1;
  if (maxDim > 100) {
    unitScale = 0.001;
  } else if (maxDim > 10) {
    unitScale = 0.01;
  }

  const normalized = new THREE.Group();
  root.scale.multiplyScalar(unitScale);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Align: X centered at 0, floor at Y = 0, back against wall Z = 0 (projecting +Z)
  root.position.x -= center.x;
  root.position.y -= box.min.y;
  root.position.z -= box.min.z;
  normalized.add(root);

  const widthCm = Math.max(40, Math.min(400, Math.round(size.x * 100)));
  const heightCm = Math.max(60, Math.min(400, Math.round(size.y * 100)));
  const depthCm = Math.max(20, Math.min(180, Math.round(size.z * 100)));

  return {
    scene: normalized,
    baseWidthM: size.x,
    baseHeightM: size.y,
    baseDepthM: size.z,
    widthCm,
    heightCm,
    depthCm,
    name: fileName.replace(/\.(glb|gltf)$/i, ""),
  };
}

const MODEL_FINISHES = {
  kupe: {
    base: "#aba39c",
    dark: "#938b84",
    light: "#bdb6af",
    plinth: "#6f6861",
    grain: false,
    roughness: 0.45,
  },
  walnut: {
    base: "#684226",
    dark: "#472a15",
    light: "#7d5232",
    plinth: "#22160e",
    grain: true,
    roughness: 0.62,
  },
  loft: {
    base: "#3a2d24",
    dark: "#241b15",
    light: "#4c3b30",
    plinth: "#181310",
    grain: true,
    roughness: 0.58,
  },
  cream: {
    base: "#dbd0c0",
    dark: "#cfc2b0",
    light: "#e5dccf",
    plinth: "#bfb29f",
    grain: false,
    roughness: 0.52,
  },
  oak: {
    base: "#caa87c",
    dark: "#b08b5e",
    light: "#d9ba91",
    plinth: "#8c6c46",
    grain: true,
    roughness: 0.6,
  },
  graphite: {
    base: "#32353b",
    dark: "#25282d",
    light: "#3f434a",
    plinth: "#1b1d21",
    grain: false,
    roughness: 0.56,
  },
};

const facadeTextureCache = new Map();
const carcassMaterialCache = new Map();
let floorShadowTexture = null;
let wallShadowTexture = null;

function createSoftShadowTexture(innerAlpha = 0.44) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
  g.addColorStop(0, `rgba(18, 13, 9, ${innerAlpha})`);
  g.addColorStop(0.55, `rgba(18, 13, 9, ${(innerAlpha * 0.42).toFixed(3)})`);
  g.addColorStop(1, "rgba(18, 13, 9, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function getFloorShadowTex() {
  if (!floorShadowTexture) {
    floorShadowTexture = createSoftShadowTexture(0.48);
  }
  return floorShadowTexture;
}

function getWallShadowTex() {
  if (!wallShadowTexture) {
    wallShadowTexture = createSoftShadowTexture(0.24);
  }
  return wallShadowTexture;
}

function createProceduralSideTexture(finish) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d");

  ctx.fillStyle = finish.base;
  ctx.fillRect(0, 0, c.width, c.height);

  if (finish.grain) {
    for (let x = 0; x < c.width; x += 2) {
      const wave = Math.sin(x * 0.17) * 0.5 + Math.cos(x * 0.07) * 0.5;
      ctx.fillStyle = wave > 0 ? finish.dark : finish.light;
      ctx.globalAlpha = 0.08 + Math.abs(wave) * 0.1;
      ctx.fillRect(x, 0, 1.5, c.height);
    }
    ctx.globalAlpha = 0.06;
    for (let i = 0; i < 48; i++) {
      const gx = ((i * 53) % c.width);
      const gw = 2 + (i % 5);
      ctx.fillStyle = i % 2 === 0 ? finish.dark : finish.light;
      ctx.fillRect(gx, 0, gw, c.height);
    }
  } else {
    const grad = ctx.createLinearGradient(0, 0, c.width, c.height);
    grad.addColorStop(0, finish.light);
    grad.addColorStop(0.5, finish.base);
    grad.addColorStop(1, finish.dark);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);
  }

  // Subtle ambient edge shading along back/front edges of side panel
  ctx.globalAlpha = 1;
  const edge = ctx.createLinearGradient(0, 0, c.width, 0);
  edge.addColorStop(0, "rgba(0,0,0,0.16)");
  edge.addColorStop(0.12, "rgba(0,0,0,0)");
  edge.addColorStop(0.88, "rgba(0,0,0,0)");
  edge.addColorStop(1, "rgba(255,255,255,0.06)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, c.width, c.height);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getCarcassMaterials(modelKey) {
  const key = MODEL_FINISHES[modelKey] ? modelKey : "walnut";
  if (carcassMaterialCache.has(key)) {
    return carcassMaterialCache.get(key);
  }
  const finish = MODEL_FINISHES[key];
  const sideTex = createProceduralSideTexture(finish);
  const sideMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: finish.roughness,
    metalness: 0.04,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(finish.plinth),
    roughness: 0.82,
    metalness: 0.02,
  });
  const fallbackFrontMat = new THREE.MeshStandardMaterial({
    map: sideTex,
    roughness: finish.roughness,
    metalness: 0.05,
  });

  const entry = { sideMat, plinthMat, fallbackFrontMat };
  carcassMaterialCache.set(key, entry);
  return entry;
}

function trimWardrobeImageToCanvas(img) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const srcCanvas = document.createElement("canvas");
  srcCanvas.width = iw;
  srcCanvas.height = ih;
  const sctx = srcCanvas.getContext("2d", { willReadFrequently: true });
  sctx.drawImage(img, 0, 0, iw, ih);

  const data = sctx.getImageData(0, 0, iw, ih).data;
  const rowThreshold = Math.max(8, Math.floor(iw * 0.14));
  const colThreshold = Math.max(8, Math.floor(ih * 0.14));

  let minY = 0;
  for (let y = 0; y < ih; y++) {
    let solid = 0;
    for (let x = 0; x < iw; x++) {
      if (data[(y * iw + x) * 4 + 3] > 180) solid++;
    }
    if (solid >= rowThreshold) {
      minY = y;
      break;
    }
  }

  let maxY = ih - 1;
  for (let y = ih - 1; y >= minY; y--) {
    let solid = 0;
    for (let x = 0; x < iw; x++) {
      if (data[(y * iw + x) * 4 + 3] > 180) solid++;
    }
    if (solid >= rowThreshold) {
      maxY = y;
      break;
    }
  }

  let minX = 0;
  for (let x = 0; x < iw; x++) {
    let solid = 0;
    for (let y = minY; y <= maxY; y++) {
      if (data[(y * iw + x) * 4 + 3] > 180) solid++;
    }
    if (solid >= colThreshold) {
      minX = x;
      break;
    }
  }

  let maxX = iw - 1;
  for (let x = iw - 1; x >= minX; x--) {
    let solid = 0;
    for (let y = minY; y <= maxY; y++) {
      if (data[(y * iw + x) * 4 + 3] > 180) solid++;
    }
    if (solid >= colThreshold) {
      maxX = x;
      break;
    }
  }

  // Inset by 2px to avoid any residual background fringe on edges
  const padX = Math.min(3, Math.floor((maxX - minX) * 0.005));
  const padY = Math.min(3, Math.floor((maxY - minY) * 0.004));
  const sx = minX + padX;
  const sy = minY + padY;
  const sw = Math.max(16, maxX - minX + 1 - padX * 2);
  const sh = Math.max(16, maxY - minY + 1 - padY * 2);

  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const octx = out.getContext("2d");
  // Fill subtle matching base color behind in case of tiny interior semi-transparent pixels
  octx.fillStyle = "#2b211a";
  octx.fillRect(0, 0, sw, sh);
  octx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

export function loadFacadeTexture(modelKey, srcUrl) {
  if (facadeTextureCache.has(modelKey)) {
    return facadeTextureCache.get(modelKey);
  }
  const promise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const trimmed = trimWardrobeImageToCanvas(img);
        const tex = new THREE.CanvasTexture(trimmed);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        resolve(tex);
      } catch {
        const tex = new THREE.Texture(img);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        resolve(tex);
      }
    };
    img.onerror = () => resolve(null);
    img.src = srcUrl;
  });
  facadeTextureCache.set(modelKey, promise);
  return promise;
}

let cachedEnvTex = null;
function applyStudioEnvironment(renderer, scene) {
  try {
    if (!cachedEnvTex) {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 256;
      const ctx = c.getContext("2d");
      // Soft realistic apartment interior gradient (warm ceiling, daylight walls, warm oak floor)
      const grad = ctx.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0.0, "#f9f6f0");
      grad.addColorStop(0.32, "#ece5da");
      grad.addColorStop(0.5, "#dfd7cb");
      grad.addColorStop(0.55, "#c5b9a8");
      grad.addColorStop(1.0, "#8f8170");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 256);

      // Soft daylight window reflection patches (gives mirror & Lacobel glass believable depth)
      ctx.fillStyle = "rgba(255, 252, 245, 0.85)";
      ctx.fillRect(64, 48, 92, 108);
      ctx.fillStyle = "rgba(255, 250, 240, 0.55)";
      ctx.fillRect(340, 40, 110, 96);
      // Warm ceiling light strip
      ctx.fillStyle = "rgba(255, 246, 228, 0.9)";
      ctx.fillRect(180, 14, 152, 18);
      // Subtle vertical window mullions
      ctx.fillStyle = "rgba(180, 170, 158, 0.45)";
      ctx.fillRect(108, 48, 4, 108);
      ctx.fillRect(64, 98, 92, 4);

      cachedEnvTex = new THREE.CanvasTexture(c);
      cachedEnvTex.mapping = THREE.EquirectangularReflectionMapping;
      cachedEnvTex.colorSpace = THREE.SRGBColorSpace;
    }
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(cachedEnvTex);
    scene.environment = envRT.texture;
    pmrem.dispose();
  } catch {
    // Fallback gracefully if PMREM is unavailable
  }
}

const kupeTextureLoader = new THREE.TextureLoader();
let kupeTexturesCache = null;

function getKupePbrTextures(onReady) {
  if (!kupeTexturesCache) {
    const load = (url) => {
      const tex = kupeTextureLoader.load(url, () => {
        if (typeof onReady === "function") onReady();
      });
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      return tex;
    };
    kupeTexturesCache = {
      door: load("./assets/kupe/door-lacobel.png"),
      carcass: load("./assets/kupe/carcass-laminate.png"),
      aluminum: load("./assets/kupe/brushed-aluminum.png"),
    };
  }
  return kupeTexturesCache;
}

function buildKupeRealisticGroup(widthM, heightM, depthM, onTextureReady) {
  const group = new THREE.Group();
  const x0 = -widthM / 2;
  const x1 = widthM / 2;
  const z0 = 0;
  const z1 = depthM;

  const sideT = 0.024;
  const topT = 0.026;
  const plinthH = 0.068;
  const bottomT = 0.022;
  const doorZoneD = Math.min(0.088, depthM * 0.28);
  const innerBackZ = z1 - doorZoneD;

  const openX0 = x0 + sideT;
  const openX1 = x1 - sideT;
  const openW = openX1 - openX0;
  const openY0 = plinthH + bottomT;
  const openY1 = heightM - topT;

  const kupeTex = getKupePbrTextures(onTextureReady);

  const mats = {
    carcass: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: kupeTex.carcass,
      roughness: 0.52,
      metalness: 0.0,
      clearcoat: 0.06,
      clearcoatRoughness: 0.35,
    }),
    plinth: new THREE.MeshStandardMaterial({
      color: 0x4a443e,
      roughness: 0.7,
      metalness: 0.0,
    }),
    recess: new THREE.MeshStandardMaterial({
      color: 0x171513,
      roughness: 0.92,
      metalness: 0.0,
    }),
    aluminum: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: kupeTex.aluminum,
      roughness: 0.25,
      metalness: 0.88,
      clearcoat: 0.18,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.2,
    }),
    glossDoor: new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: kupeTex.door,
      roughness: 0.16,
      metalness: 0.03,
      clearcoat: 0.92,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.0,
    }),
    mirror: new THREE.MeshPhysicalMaterial({
      color: 0xdce2e6,
      roughness: 0.04,
      metalness: 0.96,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.35,
    }),
  };

  const geos = [];
  const addBox = (matKey, ax0, ay0, az0, ax1, ay1, az1) => {
    const bw = Math.max(0.001, ax1 - ax0);
    const bh = Math.max(0.001, ay1 - ay0);
    const bd = Math.max(0.001, az1 - az0);
    const geo = new THREE.BoxGeometry(bw, bh, bd);
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mats[matKey]);
    mesh.position.set((ax0 + ax1) / 2, (ay0 + ay1) / 2, (az0 + az1) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  // Outer carcass
  addBox("carcass", x0, 0, z0, openX0, heightM, z1);
  addBox("carcass", openX1, 0, z0, x1, heightM, z1);
  addBox("carcass", openX0, openY1, z0, openX1, heightM, z1);
  addBox("carcass", openX0, plinthH, z0, openX1, openY0, z1);
  addBox("carcass", openX0, openY0, z0, openX1, openY1, innerBackZ);

  // Recessed floor plinth & dark interior recess
  addBox("plinth", openX0, 0, z0, openX1, plinthH, z1 - 0.024);
  addBox("recess", openX0 + 0.002, openY0 + 0.002, innerBackZ, openX1 - 0.002, openY1 - 0.002, innerBackZ + 0.004);

  // Top & bottom anodized aluminum double-track rails
  addBox("aluminum", openX0, openY1 - 0.038, z1 - 0.068, openX1, openY1, z1 - 0.004);
  addBox("aluminum", openX0, openY1 - 0.042, z1 - 0.01, openX1, openY1, z1 - 0.002);
  addBox("aluminum", openX0, openY0, z1 - 0.066, openX1, openY0 + 0.012, z1 - 0.005);
  addBox("aluminum", openX0, openY0 + 0.012, z1 - 0.024, openX1, openY0 + 0.017, z1 - 0.016);
  addBox("aluminum", openX0, openY0 + 0.012, z1 - 0.056, openX1, openY0 + 0.017, z1 - 0.048);

  // 3 staggered sliding doors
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
    addBox("aluminum", d.dx0, doorY0, dz0, d.dx0 + stileW, doorY1, dz1);
    addBox("aluminum", d.dx1 - stileW, doorY0, dz0, d.dx1, doorY1, dz1);
    addBox("aluminum", d.dx0, doorY0, dz1, d.dx0 + 0.014, doorY1, dz1 + 0.004);
    addBox("aluminum", d.dx0 + 0.002, doorY0, dz1 + 0.004, d.dx0 + 0.01, doorY1, dz1 + 0.007);
    addBox("aluminum", d.dx1 - 0.014, doorY0, dz1, d.dx1, doorY1, dz1 + 0.004);
    addBox("aluminum", d.dx1 - 0.01, doorY0, dz1 + 0.004, d.dx1 - 0.002, doorY1, dz1 + 0.007);
    addBox("aluminum", d.dx0 + stileW, doorY1 - railH, dz0 + 0.002, d.dx1 - stileW, doorY1, dz1 - 0.001);
    addBox("aluminum", d.dx0 + stileW, doorY0, dz0 + 0.002, d.dx1 - stileW, doorY0 + railH, dz1 - 0.001);
    addBox("recess", d.dx0 - 0.002, doorY0, dz0 + 0.002, d.dx0, doorY1, dz1 - 0.002);
    addBox("recess", d.dx1, doorY0, dz0 + 0.002, d.dx1 + 0.002, doorY1, dz1 - 0.002);

    if (d.isCenter) {
      addBox("mirror", d.dx0 + stileW, doorY0 + railH, dz0 + 0.005, d.dx1 - stileW, doorY1 - railH, dz1 - 0.004);
    } else {
      addBox("glossDoor", d.dx0 + stileW, doorY0 + railH, dz0 + 0.005, d.dx1 - stileW, doorY1 - railH, dz1 - 0.004);
      const div1Y = doorY0 + doorH * 0.22;
      const div2Y = doorY0 + doorH * 0.78;
      addBox("aluminum", d.dx0 + stileW, div1Y - 0.004, dz0 + 0.004, d.dx1 - stileW, div1Y + 0.004, dz1 - 0.001);
      addBox("aluminum", d.dx0 + stileW, div2Y - 0.004, dz0 + 0.004, d.dx1 - stileW, div2Y + 0.004, dz1 - 0.001);
    }
  }

  // Soft floor contact shadow
  const floorShadowGeo = new THREE.PlaneGeometry(widthM * 1.24, depthM * 1.55);
  const floorShadowMat = new THREE.MeshBasicMaterial({
    map: getFloorShadowTex(),
    transparent: true,
    depthWrite: false,
  });
  const floorShadow = new THREE.Mesh(floorShadowGeo, floorShadowMat);
  floorShadow.rotation.x = -Math.PI / 2;
  floorShadow.position.set(0, 0.002, depthM * 0.52);
  group.add(floorShadow);

  group.userData.disposeGroup = () => {
    geos.forEach((g) => g.dispose());
    Object.values(mats).forEach((m) => m.dispose());
    floorShadowGeo.dispose();
    floorShadowMat.dispose();
  };
  return group;
}

const BUILTIN_GLB_PATHS = {
  shk276: "./assets/shk276/wardrobe.glb",
  ledger: "./assets/ledger/wardrobe.glb",
  nightstand: "./assets/nightstand/wardrobe.glb",
};
const builtinGlbCache = new Map();
const builtinGlbPromises = new Map();

function loadBuiltinGlbModel(modelKey, glbUrl) {
  if (builtinGlbPromises.has(modelKey)) {
    return builtinGlbPromises.get(modelKey);
  }
  const p = fetch(glbUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`Failed to fetch ${glbUrl}: ${res.status}`);
      return res.arrayBuffer();
    })
    .then((buf) => parseCustomGlbBuffer(buf, modelKey))
    .then((parsed) => {
      parsed.scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      builtinGlbCache.set(modelKey, parsed);
      return parsed;
    })
    .catch((err) => {
      console.warn("Builtin GLB load error:", err);
      return null;
    });
  builtinGlbPromises.set(modelKey, p);
  return p;
}

export function buildWardrobeMeshGroup({
  modelKey,
  srcUrl,
  widthM,
  heightM,
  depthM,
  customTemplate = null,
  onTextureReady,
}) {
  if (BUILTIN_GLB_PATHS[modelKey]) {
    const group = new THREE.Group();
    const floorShadowGeo = new THREE.PlaneGeometry(widthM * 1.24, depthM * 1.55);
    const floorShadowMat = new THREE.MeshBasicMaterial({
      map: getFloorShadowTex(),
      transparent: true,
      depthWrite: false,
    });
    const floorShadow = new THREE.Mesh(floorShadowGeo, floorShadowMat);
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.set(0, 0.002, depthM * 0.52);
    group.add(floorShadow);

    const mountTemplate = (tpl) => {
      const cloned = tpl.scene.clone(true);
      const sx = tpl.baseWidthM > 0 ? widthM / tpl.baseWidthM : 1;
      const sy = tpl.baseHeightM > 0 ? heightM / tpl.baseHeightM : 1;
      const sz = tpl.baseDepthM > 0 ? depthM / tpl.baseDepthM : 1;
      cloned.scale.set(sx, sy, sz);
      group.add(cloned);
    };

    const cached = builtinGlbCache.get(modelKey);
    if (cached) {
      mountTemplate(cached);
    } else {
      loadBuiltinGlbModel(modelKey, BUILTIN_GLB_PATHS[modelKey]).then((tpl) => {
        if (!tpl) return;
        mountTemplate(tpl);
        if (typeof onTextureReady === "function") onTextureReady();
      });
    }

    group.userData.disposeGroup = () => {
      floorShadowGeo.dispose();
      floorShadowMat.dispose();
    };
    return group;
  }

  if (modelKey === "custom" && customTemplate && customTemplate.scene) {
    const group = new THREE.Group();
    const cloned = customTemplate.scene.clone(true);
    const sx = customTemplate.baseWidthM > 0 ? widthM / customTemplate.baseWidthM : 1;
    const sy = customTemplate.baseHeightM > 0 ? heightM / customTemplate.baseHeightM : 1;
    const sz = customTemplate.baseDepthM > 0 ? depthM / customTemplate.baseDepthM : 1;
    cloned.scale.set(sx, sy, sz);
    group.add(cloned);

    const floorShadowGeo = new THREE.PlaneGeometry(widthM * 1.24, depthM * 1.55);
    const floorShadowMat = new THREE.MeshBasicMaterial({
      map: getFloorShadowTex(),
      transparent: true,
      depthWrite: false,
    });
    const floorShadow = new THREE.Mesh(floorShadowGeo, floorShadowMat);
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.set(0, 0.002, depthM * 0.52);
    group.add(floorShadow);

    group.userData.disposeGroup = () => {
      floorShadowGeo.dispose();
      floorShadowMat.dispose();
    };
    return group;
  }

  if (modelKey === "kupe") {
    return buildKupeRealisticGroup(widthM, heightM, depthM, onTextureReady);
  }
  const group = new THREE.Group();

  if (modelKey === "custom" && customTemplate && customTemplate.scene) {
    const cloned = customTemplate.scene.clone(true);
    const sx = customTemplate.baseWidthM > 0 ? widthM / customTemplate.baseWidthM : 1;
    const sy = customTemplate.baseHeightM > 0 ? heightM / customTemplate.baseHeightM : 1;
    const sz = customTemplate.baseDepthM > 0 ? depthM / customTemplate.baseDepthM : 1;
    cloned.scale.set(sx, sy, sz);
    group.add(cloned);

    const floorShadowGeo = new THREE.PlaneGeometry(widthM * 1.24, depthM * 1.55);
    const floorShadowMat = new THREE.MeshBasicMaterial({
      map: getFloorShadowTex(),
      transparent: true,
      depthWrite: false,
    });
    const floorShadow = new THREE.Mesh(floorShadowGeo, floorShadowMat);
    floorShadow.rotation.x = -Math.PI / 2;
    floorShadow.position.set(0, 0.002, depthM * 0.52);
    group.add(floorShadow);

    group.userData.disposeGroup = () => {
      floorShadowGeo.dispose();
      floorShadowMat.dispose();
    };
    return group;
  }

  const { sideMat, plinthMat, fallbackFrontMat } = getCarcassMaterials(modelKey);

  const plinthH = Math.min(0.055, heightM * 0.025);
  const bodyH = Math.max(0.2, heightM - plinthH);

  // Recessed plinth: Y [0 .. plinthH], Z [0 .. depthM - 0.03]
  const plinthDepth = Math.max(0.12, depthM - 0.03);
  const plinthGeo = new THREE.BoxGeometry(widthM * 0.988, plinthH, plinthDepth);
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.position.set(0, plinthH / 2, plinthDepth / 2);
  group.add(plinthMesh);

  // Main cabinet body + doors: Y [plinthH .. heightM], Z [0 .. depthM]
  const frontMat = fallbackFrontMat.clone();
  const materials = [
    sideMat,   // +X right side
    sideMat,   // -X left side
    sideMat,   // +Y top
    plinthMat, // -Y bottom
    frontMat,  // +Z photorealistic front doors
    sideMat,   // -Z back
  ];

  const bodyGeo = new THREE.BoxGeometry(widthM, bodyH, depthM);
  const bodyMesh = new THREE.Mesh(bodyGeo, materials);
  bodyMesh.position.set(0, plinthH + bodyH / 2, depthM / 2);
  group.add(bodyMesh);

  // Crisp subtle edge highlight so 3D depth reads cleanly from every angle
  const edgesGeo = new THREE.EdgesGeometry(bodyGeo);
  const edgesMat = new THREE.LineBasicMaterial({
    color: 0x1e1813,
    transparent: true,
    opacity: 0.16,
  });
  const edgesLine = new THREE.LineSegments(edgesGeo, edgesMat);
  edgesLine.position.copy(bodyMesh.position);
  group.add(edgesLine);

  // Soft floor contact shadow
  const floorShadowGeo = new THREE.PlaneGeometry(widthM * 1.24, depthM * 1.55);
  const floorShadowMat = new THREE.MeshBasicMaterial({
    map: getFloorShadowTex(),
    transparent: true,
    depthWrite: false,
  });
  const floorShadow = new THREE.Mesh(floorShadowGeo, floorShadowMat);
  floorShadow.rotation.x = -Math.PI / 2;
  floorShadow.position.set(0, 0.002, depthM * 0.52);
  group.add(floorShadow);

  // Soft wall contact shadow
  const wallShadowGeo = new THREE.PlaneGeometry(widthM * 1.14, heightM * 1.07);
  const wallShadowMat = new THREE.MeshBasicMaterial({
    map: getWallShadowTex(),
    transparent: true,
    depthWrite: false,
  });
  const wallShadow = new THREE.Mesh(wallShadowGeo, wallShadowMat);
  wallShadow.position.set(0, heightM * 0.5, 0.002);
  group.add(wallShadow);

  loadFacadeTexture(modelKey, srcUrl).then((tex) => {
    if (!tex) return;
    frontMat.map = tex;
    frontMat.color.setHex(0xffffff);
    frontMat.roughness = 0.48;
    frontMat.metalness = 0.05;
    frontMat.needsUpdate = true;
    if (typeof onTextureReady === "function") {
      onTextureReady();
    }
  });

  group.userData.disposeGroup = () => {
    plinthGeo.dispose();
    bodyGeo.dispose();
    edgesGeo.dispose();
    edgesMat.dispose();
    frontMat.dispose();
    floorShadowGeo.dispose();
    floorShadowMat.dispose();
    wallShadowGeo.dispose();
    wallShadowMat.dispose();
  };

  return group;
}

function disposeChildren(group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    if (child.userData && typeof child.userData.disposeGroup === "function") {
      child.userData.disposeGroup();
    } else {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material.forEach((m) => m.dispose());
        } else {
          child.material.dispose();
        }
      }
    }
  }
}

export function createRoomPreview3D(canvasEl, { onYawChange, onZoomChange } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0xf6f4ef, 1);

  const scene = new THREE.Scene();
  applyStudioEnvironment(renderer, scene);
  const camera = new THREE.PerspectiveCamera(42, 1.3, 0.05, 40);

  const hemi = new THREE.HemisphereLight(0xfffcf6, 0xd4c9ba, 1.2);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xfff5e6, 1.35);
  dirLight.position.set(2.8, 4.4, 3.8);
  dirLight.castShadow = true;
  dirLight.shadow.mapSize.width = 1024;
  dirLight.shadow.mapSize.height = 1024;
  dirLight.shadow.camera.near = 0.5;
  dirLight.shadow.camera.far = 14;
  dirLight.shadow.camera.left = -3.2;
  dirLight.shadow.camera.right = 3.2;
  dirLight.shadow.camera.top = 3.2;
  dirLight.shadow.camera.bottom = -1.2;
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.normalBias = 0.015;
  dirLight.shadow.radius = 3;
  scene.add(dirLight);

  const fillLight = new THREE.DirectionalLight(0xefe9df, 0.45);
  fillLight.position.set(-2.5, 2.2, 2.4);
  scene.add(fillLight);

  const contentGroup = new THREE.Group();
  scene.add(contentGroup);

  let currentParams = {
    modelKey: "shk276",
    modelSrc: "./assets/wardrobe-kupe.png",
    wardrobeW: 180,
    wardrobeH: 240,
    wardrobeD: 60,
    roomW: 360,
    roomH: 260,
    roomL: 420,
    nicheW: 200,
    nicheH: 250,
    nicheD: 70,
    fits: true,
    viewMode: "room", // "room" | "niche"
    yawDeg: 23,
    zoomFactor: 1,
  };

  function resizeIfNeeded() {
    const parent = canvasEl.parentElement || canvasEl;
    const w = Math.max(240, parent.clientWidth || 320);
    const h = Math.max(240, parent.clientHeight || 320);
    if (canvasEl.width !== Math.round(w * renderer.getPixelRatio()) || canvasEl.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function updateCameraFraming() {
    resizeIfNeeded();
    const rW = Math.max(1.2, currentParams.roomW / 100);
    const rH = Math.max(1.8, currentParams.roomH / 100);
    const rL = Math.max(1.2, currentParams.roomL / 100);
    const nW = Math.max(0.8, currentParams.nicheW / 100);
    const nH = Math.max(1.5, currentParams.nicheH / 100);
    const nD = Math.max(0.4, currentParams.nicheD / 100);
    const wW = currentParams.wardrobeW / 100;
    const wH = currentParams.wardrobeH / 100;
    const wD = currentParams.wardrobeD / 100;

    const yawRad = THREE.MathUtils.degToRad(currentParams.yawDeg);
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const minFov = Math.min(vFov, hFov);

    const zoom = THREE.MathUtils.clamp(currentParams.zoomFactor || 1, 0.55, 2.4);

    if (currentParams.viewMode === "niche") {
      const spanW = Math.max(nW, wW) * 1.28;
      const spanH = Math.max(nH, wH) * 1.22;
      const spanD = Math.max(nD, wD);
      const radius = Math.hypot(spanW / 2, spanH / 2, spanD / 2);
      const dist = (radius / Math.sin(minFov / 2)) * 1.04 * zoom;
      const target = new THREE.Vector3(0, Math.max(nH, wH) * 0.48, -rL / 2 + spanD * 0.42);
      const pitchRad = THREE.MathUtils.degToRad(9);

      camera.position.set(
        target.x + Math.sin(yawRad) * Math.cos(pitchRad) * dist,
        target.y + Math.sin(pitchRad) * dist,
        target.z + Math.cos(yawRad) * Math.cos(pitchRad) * dist
      );
      camera.lookAt(target);
    } else {
      const radius = Math.hypot(rW / 2, rH / 2, rL / 2);
      const dist = (radius / Math.sin(minFov / 2)) * 1.05 * zoom;
      const target = new THREE.Vector3(0, rH * 0.46, 0);
      const pitchRad = THREE.MathUtils.degToRad(14);

      camera.position.set(
        target.x + Math.sin(yawRad) * Math.cos(pitchRad) * dist,
        target.y + Math.sin(pitchRad) * dist,
        target.z + Math.cos(yawRad) * Math.cos(pitchRad) * dist
      );
      camera.lookAt(target);
    }
  }

  function render() {
    updateCameraFraming();
    renderer.render(scene, camera);
  }

  function rebuildScene() {
    disposeChildren(contentGroup);

    const rW = Math.max(1.2, currentParams.roomW / 100);
    const rH = Math.max(1.8, currentParams.roomH / 100);
    const rL = Math.max(1.2, currentParams.roomL / 100);
    const nW = Math.max(0.6, currentParams.nicheW / 100);
    const nH = Math.max(1.0, currentParams.nicheH / 100);
    const nD = Math.max(0.3, currentParams.nicheD / 100);
    const wW = currentParams.wardrobeW / 100;
    const wH = currentParams.wardrobeH / 100;
    const wD = currentParams.wardrobeD / 100;

    // 1. Subtle architectural floor & back wall planes
    const floorGeo = new THREE.PlaneGeometry(rW, rL);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xebe5db,
      roughness: 0.92,
      metalness: 0.0,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, 0, 0);
    floorMesh.receiveShadow = true;
    contentGroup.add(floorMesh);

    const backWallGeo = new THREE.PlaneGeometry(rW, rH);
    const backWallMat = new THREE.MeshStandardMaterial({
      color: 0xf1ede4,
      roughness: 0.95,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const backWallMesh = new THREE.Mesh(backWallGeo, backWallMat);
    backWallMesh.position.set(0, rH / 2, -rL / 2);
    backWallMesh.receiveShadow = true;
    contentGroup.add(backWallMesh);

    // 2. Room wireframe box (1:1 scale)
    const roomBoxGeo = new THREE.BoxGeometry(rW, rH, rL);
    const roomEdgesGeo = new THREE.EdgesGeometry(roomBoxGeo);
    roomBoxGeo.dispose();
    const roomEdgesMat = new THREE.LineBasicMaterial({
      color: 0x9e9386,
      transparent: true,
      opacity: 0.72,
    });
    const roomWire = new THREE.LineSegments(roomEdgesGeo, roomEdgesMat);
    roomWire.position.set(0, rH / 2, 0);
    contentGroup.add(roomWire);

    // 3. Dashed niche bounds ("Место под шкаф")
    const nicheBoxGeo = new THREE.BoxGeometry(nW, nH, nD);
    const nicheEdgesGeo = new THREE.EdgesGeometry(nicheBoxGeo);
    nicheBoxGeo.dispose();
    const nicheMat = new THREE.LineDashedMaterial({
      color: currentParams.fits ? 0x3b3129 : 0xa1261e,
      dashSize: 0.07,
      gapSize: 0.045,
    });
    const nicheWire = new THREE.LineSegments(nicheEdgesGeo, nicheMat);
    nicheWire.position.set(0, nH / 2, -rL / 2 + nD / 2 + 0.002);
    nicheWire.computeLineDistances();
    contentGroup.add(nicheWire);

    // 4. True 3D Photorealistic Wardrobe against back wall
    const wardrobeGroup = buildWardrobeMeshGroup({
      modelKey: currentParams.modelKey,
      srcUrl: currentParams.modelSrc,
      widthM: wW,
      heightM: wH,
      depthM: wD,
      customTemplate: currentParams.customTemplate || null,
      onTextureReady: render,
    });
    wardrobeGroup.position.set(0, 0, -rL / 2 + 0.003);
    contentGroup.add(wardrobeGroup);

    render();
  }

  // Interactive drag-to-orbit + 2-finger pinch & mouse-wheel zoom on 3D preview canvas
  const roomPointers = new Map();
  let lastX = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;

  function pDist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  canvasEl.addEventListener("pointerdown", (e) => {
    canvasEl.setPointerCapture(e.pointerId);
    roomPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (roomPointers.size === 1) {
      lastX = e.clientX;
    } else if (roomPointers.size === 2) {
      const [p1, p2] = Array.from(roomPointers.values());
      pinchStartDist = pDist(p1, p2);
      pinchStartZoom = currentParams.zoomFactor || 1;
    }
  });
  canvasEl.addEventListener("pointermove", (e) => {
    if (!roomPointers.has(e.pointerId)) return;
    roomPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (roomPointers.size === 1) {
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      currentParams.yawDeg = Math.max(-65, Math.min(65, Math.round(currentParams.yawDeg + dx * 0.35)));
      if (typeof onYawChange === "function") {
        onYawChange(currentParams.yawDeg);
      }
      render();
    } else if (roomPointers.size === 2 && pinchStartDist > 10) {
      const [p1, p2] = Array.from(roomPointers.values());
      const ratio = pinchStartDist / Math.max(20, pDist(p1, p2));
      currentParams.zoomFactor = THREE.MathUtils.clamp(pinchStartZoom * ratio, 0.6, 2.4);
      if (typeof onZoomChange === "function") {
        onZoomChange(currentParams.zoomFactor);
      }
      render();
    }
  });
  const endDrag = (e) => {
    roomPointers.delete(e.pointerId);
    if (roomPointers.size === 1) {
      lastX = Array.from(roomPointers.values())[0].x;
    }
  };
  canvasEl.addEventListener("pointerup", endDrag);
  canvasEl.addEventListener("pointercancel", endDrag);

  canvasEl.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const step = e.deltaY > 0 ? 0.1 : -0.1;
      currentParams.zoomFactor = THREE.MathUtils.clamp((currentParams.zoomFactor || 1) + step, 0.6, 2.4);
      if (typeof onZoomChange === "function") {
        onZoomChange(currentParams.zoomFactor);
      }
      render();
    },
    { passive: false }
  );

  new ResizeObserver(() => render()).observe(canvasEl.parentElement || canvasEl);

  return {
    update(nextParams) {
      const prev = currentParams;
      currentParams = { ...currentParams, ...nextParams };
      const geometryChanged =
        prev.modelKey !== currentParams.modelKey ||
        prev.customTemplate !== currentParams.customTemplate ||
        prev.wardrobeW !== currentParams.wardrobeW ||
        prev.wardrobeH !== currentParams.wardrobeH ||
        prev.wardrobeD !== currentParams.wardrobeD ||
        prev.roomW !== currentParams.roomW ||
        prev.roomH !== currentParams.roomH ||
        prev.roomL !== currentParams.roomL ||
        prev.nicheW !== currentParams.nicheW ||
        prev.nicheH !== currentParams.nicheH ||
        prev.nicheD !== currentParams.nicheD ||
        prev.fits !== currentParams.fits ||
        contentGroup.children.length === 0;

      if (geometryChanged) {
        rebuildScene();
      } else {
        render();
      }
    },
    render,
  };
}

export function createLiveCameraAR3D(canvasEl, { onDistanceChange, onWallAngleChange } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas: canvasEl,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  applyStudioEnvironment(renderer, scene);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 35);
  const EYE_HEIGHT_M = 1.2;

  const hemi = new THREE.HemisphereLight(0xffffff, 0xcabfb0, 1.35);
  scene.add(hemi);

  const dirLight = new THREE.DirectionalLight(0xfff6ea, 1.15);
  dirLight.position.set(1.8, 3.4, 3.2);
  scene.add(dirLight);

  const wallAnchor = new THREE.Group();
  scene.add(wallAnchor);

  const wardrobeHolder = new THREE.Group();
  const guidesHolder = new THREE.Group();
  wallAnchor.add(wardrobeHolder);
  wallAnchor.add(guidesHolder);

  let state = {
    active: false,
    modelKey: "shk276",
    modelSrc: "./assets/wardrobe-kupe.png",
    wardrobeW: 180,
    wardrobeH: 240,
    wardrobeD: 60,
    roomW: 360,
    roomH: 260,
    roomL: 420,
    nicheW: 200,
    nicheH: 250,
    nicheD: 70,
    fits: true,
    distM: 3.6,
    wallAngleDeg: 0,
    panX: 0,
    floorOffsetY: 0,
    showGuides: true,
    gyroEnabled: true,
    gyroBaselineBeta: null,
    gyroCurrentBeta: null,
    smoothedPitchDeg: 0,
  };

  let rafId = 0;

  function resize() {
    const parent = canvasEl.parentElement || canvasEl;
    const w = Math.max(240, parent.clientWidth || window.innerWidth || 390);
    const h = Math.max(240, parent.clientHeight || window.innerHeight || 720);
    if (canvasEl.width !== Math.round(w * renderer.getPixelRatio()) || canvasEl.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
    }
    const aspect = w / h;
    camera.aspect = aspect;
    camera.fov = aspect < 1 ? 72 : 54;
    camera.updateProjectionMatrix();
  }

  function rebuildWardrobeAndGuides() {
    disposeChildren(wardrobeHolder);
    disposeChildren(guidesHolder);

    const wW = state.wardrobeW / 100;
    const wH = state.wardrobeH / 100;
    const wD = state.wardrobeD / 100;
    const rW = Math.max(1.2, state.roomW / 100);
    const rH = Math.max(1.8, state.roomH / 100);
    const nW = Math.max(0.6, state.nicheW / 100);
    const nH = Math.max(1.0, state.nicheH / 100);
    const nD = Math.max(0.3, state.nicheD / 100);

    const wardrobeGroup = buildWardrobeMeshGroup({
      modelKey: state.modelKey,
      srcUrl: state.modelSrc,
      widthM: wW,
      heightM: wH,
      depthM: wD,
      customTemplate: state.customTemplate || null,
      onTextureReady: renderOnce,
    });
    wardrobeHolder.add(wardrobeGroup);

    // Baseboard floor line ("линия плинтуса стены") + ceiling tick
    const linePts = [
      new THREE.Vector3(-rW / 2, 0.004, 0.005),
      new THREE.Vector3(rW / 2, 0.004, 0.005),
      // Left corner vertical tick (40 cm) + forward floor tick (60 cm)
      new THREE.Vector3(-rW / 2, 0.004, 0.005),
      new THREE.Vector3(-rW / 2, 0.42, 0.005),
      new THREE.Vector3(-rW / 2, 0.004, 0.005),
      new THREE.Vector3(-rW / 2, 0.004, 0.55),
      // Right corner vertical tick + forward floor tick
      new THREE.Vector3(rW / 2, 0.004, 0.005),
      new THREE.Vector3(rW / 2, 0.42, 0.005),
      new THREE.Vector3(rW / 2, 0.004, 0.005),
      new THREE.Vector3(rW / 2, 0.004, 0.55),
      // Ceiling line mark
      new THREE.Vector3(-rW * 0.28, rH, 0.005),
      new THREE.Vector3(rW * 0.28, rH, 0.005),
    ];
    const wallGuideGeo = new THREE.BufferGeometry().setFromPoints(linePts);
    const wallGuideMat = new THREE.LineBasicMaterial({
      color: 0xffe8b8,
      transparent: true,
      opacity: 0.85,
    });
    guidesHolder.add(new THREE.LineSegments(wallGuideGeo, wallGuideMat));

    // Dashed 3D Niche box ("Место под шкаф")
    const nicheGeo = new THREE.BoxGeometry(nW, nH, nD);
    const nicheEdges = new THREE.EdgesGeometry(nicheGeo);
    nicheGeo.dispose();
    const nicheMat = new THREE.LineDashedMaterial({
      color: state.fits ? 0x6ee7a0 : 0xff7b72,
      dashSize: 0.08,
      gapSize: 0.05,
    });
    const nicheWire = new THREE.LineSegments(nicheEdges, nicheMat);
    nicheWire.position.set(0, nH / 2, nD / 2 + 0.004);
    nicheWire.computeLineDistances();
    guidesHolder.add(nicheWire);

    guidesHolder.visible = state.showGuides;
  }

  function applyTransforms() {
    resize();
    camera.position.set(0, EYE_HEIGHT_M, state.distM);

    let targetPitchDeg = 0;
    if (state.gyroEnabled && state.gyroCurrentBeta !== null && state.gyroBaselineBeta !== null) {
      // On portrait smartphone held upright (~75-85 deg beta), tilting down decreases beta
      const deltaBeta = THREE.MathUtils.clamp(state.gyroCurrentBeta - state.gyroBaselineBeta, -32, 32);
      state.smoothedPitchDeg += (deltaBeta * 0.75 - state.smoothedPitchDeg) * 0.18;
      targetPitchDeg = state.smoothedPitchDeg;
    } else {
      state.smoothedPitchDeg = 0;
    }

    camera.rotation.set(THREE.MathUtils.degToRad(targetPitchDeg), 0, 0);
    wallAnchor.position.set(state.panX, state.floorOffsetY, 0);
    wallAnchor.rotation.set(0, THREE.MathUtils.degToRad(state.wallAngleDeg), 0);
    guidesHolder.visible = state.showGuides;
  }

  function renderOnce() {
    applyTransforms();
    renderer.render(scene, camera);
  }

  function loop() {
    if (!state.active) return;
    renderOnce();
    rafId = requestAnimationFrame(loop);
  }

  function onDeviceOrientation(e) {
    if (!state.active || typeof e.beta !== "number") return;
    if (state.gyroBaselineBeta === null) {
      state.gyroBaselineBeta = e.beta;
    }
    state.gyroCurrentBeta = e.beta;
  }

  // Touch gestures: 1-finger pan on wall/floor + 2-finger pinch for distance
  const pointers = new Map();
  let lastSingle = null;
  let pinchStartDist = 0;
  let pinchStartMeters = 3.1;

  function dist2(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  canvasEl.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    canvasEl.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      lastSingle = { x: e.clientX, y: e.clientY };
    } else if (pointers.size === 2) {
      const [p1, p2] = Array.from(pointers.values());
      pinchStartDist = dist2(p1, p2);
      pinchStartMeters = state.distM;
      lastSingle = null;
    }
  });

  canvasEl.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const h = Math.max(300, canvasEl.clientHeight || window.innerHeight);
    const metersPerPx = (2 * state.distM * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / h;

    if (pointers.size === 1 && lastSingle) {
      const dx = e.clientX - lastSingle.x;
      const dy = e.clientY - lastSingle.y;
      lastSingle = { x: e.clientX, y: e.clientY };
      state.panX = THREE.MathUtils.clamp(state.panX + dx * metersPerPx, -2.5, 2.5);
      state.floorOffsetY = THREE.MathUtils.clamp(state.floorOffsetY - dy * metersPerPx, -1.4, 1.2);
      if (!state.active) renderOnce();
    } else if (pointers.size === 2 && pinchStartDist > 10) {
      const [p1, p2] = Array.from(pointers.values());
      const ratio = pinchStartDist / Math.max(20, dist2(p1, p2));
      state.distM = THREE.MathUtils.clamp(pinchStartMeters * ratio, 1.4, 9.0);
      if (typeof onDistanceChange === "function") {
        onDistanceChange(state.distM);
      }
      if (!state.active) renderOnce();
    }
  });

  function releasePointer(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 1) {
      lastSingle = Array.from(pointers.values())[0];
    } else {
      lastSingle = null;
    }
  }
  canvasEl.addEventListener("pointerup", releasePointer);
  canvasEl.addEventListener("pointercancel", releasePointer);

  return {
    async start(initialParams) {
      if (
        typeof window.DeviceOrientationEvent !== "undefined" &&
        typeof window.DeviceOrientationEvent.requestPermission === "function"
      ) {
        try {
          await window.DeviceOrientationEvent.requestPermission();
        } catch {
          // Proceed with touch controls if user declines motion sensor permission
        }
      }

      resize();
      const spanM = Math.max(initialParams.nicheW || 200, initialParams.wardrobeW || 180) / 100;
      const halfVRad = THREE.MathUtils.degToRad(camera.fov / 2);
      const halfHTan = Math.tan(halfVRad) * camera.aspect;
      const minWidthDist = (spanM * 1.26) / (2 * Math.max(0.22, halfHTan));
      const minHeightDist = (((initialParams.roomH || 260) / 100 - EYE_HEIGHT_M) * 1.5) / Math.tan(halfVRad);
      const roomBasedDist = (initialParams.roomL || 420) / 100 - 0.6;
      const defaultDist = THREE.MathUtils.clamp(
        Math.max(roomBasedDist, minWidthDist, minHeightDist),
        2.2,
        5.8
      );
      state = {
        ...state,
        ...initialParams,
        distM: defaultDist,
        panX: 0,
        floorOffsetY: 0,
        wallAngleDeg: 0,
        active: true,
        gyroBaselineBeta: null,
        gyroCurrentBeta: null,
      };

      window.addEventListener("deviceorientation", onDeviceOrientation, true);
      rebuildWardrobeAndGuides();
      cancelAnimationFrame(rafId);
      loop();
      return state.distM;
    },

    stop() {
      state.active = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener("deviceorientation", onDeviceOrientation, true);
    },

    updateSpecs(nextSpecs) {
      state = { ...state, ...nextSpecs };
      rebuildWardrobeAndGuides();
      renderOnce();
    },

    setDistance(distM) {
      state.distM = THREE.MathUtils.clamp(distM, 1.4, 9.0);
      renderOnce();
    },

    setWallAngle(deg) {
      state.wallAngleDeg = THREE.MathUtils.clamp(deg, -55, 55);
      if (typeof onWallAngleChange === "function") {
        onWallAngleChange(state.wallAngleDeg);
      }
      renderOnce();
    },

    setShowGuides(flag) {
      state.showGuides = Boolean(flag);
      guidesHolder.visible = state.showGuides;
      renderOnce();
    },

    resetPlacement() {
      state.panX = 0;
      state.floorOffsetY = 0;
      state.wallAngleDeg = 0;
      state.gyroBaselineBeta = state.gyroCurrentBeta;
      renderOnce();
    },

    captureSnapshot(videoEl, fallbackImgEl, badgeText) {
      renderOnce();
      const dpr = 2;
      const w = Math.round((canvasEl.clientWidth || window.innerWidth) * dpr);
      const h = Math.round((canvasEl.clientHeight || window.innerHeight) * dpr);
      const out = document.createElement("canvas");
      out.width = w;
      out.height = h;
      const ctx = out.getContext("2d");

      const drawCover = (el, sw, sh) => {
        const sc = Math.max(w / sw, h / sh);
        const dw = sw * sc;
        const dh = sh * sc;
        ctx.drawImage(el, (w - dw) / 2, (h - dh) / 2, dw, dh);
      };

      if (videoEl && !videoEl.hidden && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        drawCover(videoEl, videoEl.videoWidth, videoEl.videoHeight);
      } else if (fallbackImgEl && !fallbackImgEl.hidden && fallbackImgEl.naturalWidth > 0) {
        drawCover(fallbackImgEl, fallbackImgEl.naturalWidth, fallbackImgEl.naturalHeight);
      } else {
        ctx.fillStyle = "#1c1917";
        ctx.fillRect(0, 0, w, h);
      }

      ctx.drawImage(canvasEl, 0, 0, w, h);

      if (badgeText) {
        const fontSize = Math.max(22, Math.round(w * 0.032));
        ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
        const tw = ctx.measureText(badgeText).width;
        const padX = fontSize * 0.8;
        const bw = tw + padX * 2;
        const bh = fontSize * 2.0;
        ctx.fillStyle = "rgba(24, 20, 17, 0.78)";
        ctx.beginPath();
        ctx.roundRect(24, 24, bw, bh, bh / 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.fillText(badgeText, 24 + padX, 24 + fontSize * 1.34);
      }

      return out;
    },
  };
}
