import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const WIDTH_OPTIONS = [120, 150, 180, 200, 240];

const COLOR_PRESETS = {
  walnut: {
    label: "Орех",
    base: "#7a4c2a",
    grain: "#4f2e17",
    highlight: "#91603b",
    slat: "#5c361c",
    plinth: "#231a14",
    handle: "#362b22",
    roughness: 0.62,
    isWood: true,
  },
  oak: {
    label: "Светлый дуб",
    base: "#cfa97c",
    grain: "#ab8356",
    highlight: "#dfc199",
    slat: "#b58d5e",
    plinth: "#3c332b",
    handle: "#322d29",
    roughness: 0.65,
    isWood: true,
  },
  white: {
    label: "Белый матовый",
    base: "#f1efe9",
    grain: "#e3e0d8",
    highlight: "#faf9f6",
    slat: "#dedad1",
    plinth: "#d5d0c7",
    handle: "#2c2a29",
    roughness: 0.56,
    isWood: false,
  },
  graphite: {
    label: "Графит",
    base: "#3c4047",
    grain: "#2e3137",
    highlight: "#4b5058",
    slat: "#292c31",
    plinth: "#1b1d21",
    handle: "#b39972",
    roughness: 0.55,
    isWood: false,
  },
};

const FACADE_LABELS = {
  slatted: "Реечный",
  smooth: "Гладкий",
  mirror: "С зеркалом",
};

const state = {
  mode: "3d", // "3d" | "photo" | "niche"
  color: "walnut",
  facade: "slatted",
  width: 180,
  height: 240,
  depth: 60,
  photo: {
    x: 0,
    y: 0,
    scale: 1,
    yawDeg: 0,
    hasUserPhoto: false,
  },
};

const materialCache = new Map();
let mirrorMaterialCache = null;
let shadowTextureCache = null;

function createSeededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createWoodMaterial(colorKey, variant = "base") {
  const cacheKey = `${colorKey}:${variant}`;
  if (materialCache.has(cacheKey)) {
    return materialCache.get(cacheKey);
  }

  const preset = COLOR_PRESETS[colorKey];
  const size = preset.isWood ? 512 : 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  const baseHex = variant === "slat" ? preset.slat : preset.base;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const rand = createSeededRandom(colorKey.length * 997 + variant.length * 131);

  if (preset.isWood) {
    // Rich vertical wood fibers & natural subtle planks
    for (let i = 0; i < 480; i++) {
      const x = rand() * size;
      const w = 0.8 + rand() * 3.2;
      ctx.fillStyle = rand() > 0.45 ? preset.grain : preset.highlight;
      ctx.globalAlpha = variant === "slat" ? 0.12 + rand() * 0.14 : 0.08 + rand() * 0.14;
      ctx.fillRect(x, 0, w, size);
    }
    // Gentle organic grain waves
    ctx.strokeStyle = preset.grain;
    for (let i = 0; i < 42; i++) {
      let x = rand() * size;
      ctx.globalAlpha = 0.09 + rand() * 0.09;
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      for (let y = 0; y <= size; y += 32) {
        x += (rand() - 0.5) * 4.5;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  } else {
    // Fine matte architectural texture
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = rand() > 0.5 ? preset.grain : preset.highlight;
      ctx.globalAlpha = 0.04;
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
  }

  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;

  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: preset.roughness,
    metalness: 0.02,
  });

  materialCache.set(cacheKey, mat);
  return mat;
}

function getMirrorMaterial() {
  if (mirrorMaterialCache) return mirrorMaterialCache;

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const skyGrad = ctx.createLinearGradient(0, 0, 512, 512);
  skyGrad.addColorStop(0, "#eef3f7");
  skyGrad.addColorStop(0.35, "#cfd9e0");
  skyGrad.addColorStop(0.55, "#e6e9ec");
  skyGrad.addColorStop(1, "#aeb8c0");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Diagonal architectural light reflection sheen
  ctx.fillStyle = "rgba(255, 255, 255, 0.34)";
  ctx.beginPath();
  ctx.moveTo(70, 0);
  ctx.lineTo(175, 0);
  ctx.lineTo(420, 512);
  ctx.lineTo(310, 512);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
  ctx.beginPath();
  ctx.moveTo(215, 0);
  ctx.lineTo(255, 0);
  ctx.lineTo(490, 512);
  ctx.lineTo(450, 512);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  mirrorMaterialCache = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.08,
    metalness: 0.85,
  });
  return mirrorMaterialCache;
}

function getContactShadowTexture() {
  if (shadowTextureCache) return shadowTextureCache;

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 122);
  grad.addColorStop(0, "rgba(20, 16, 12, 0.40)");
  grad.addColorStop(0.55, "rgba(20, 16, 12, 0.16)");
  grad.addColorStop(1, "rgba(20, 16, 12, 0.0)");

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  shadowTextureCache = new THREE.CanvasTexture(canvas);
  return shadowTextureCache;
}

function buildDemoRoomDataUrl() {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 960;
  const ctx = canvas.getContext("2d");

  // Warm sunlit plaster wall
  const wallGrad = ctx.createLinearGradient(0, 0, 0, 680);
  wallGrad.addColorStop(0, "#ece7df");
  wallGrad.addColorStop(0.75, "#e4ddd3");
  wallGrad.addColorStop(1, "#d9d0c4");
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, 1280, 680);

  // Diagonal natural sunlight patch from left window
  ctx.fillStyle = "rgba(255, 251, 242, 0.42)";
  ctx.beginPath();
  ctx.moveTo(0, 80);
  ctx.lineTo(540, 0);
  ctx.lineTo(940, 680);
  ctx.lineTo(0, 680);
  ctx.closePath();
  ctx.fill();

  // Skirting board (плинтус)
  ctx.fillStyle = "#f4f1eb";
  ctx.fillRect(0, 646, 1280, 34);
  ctx.fillStyle = "rgba(0,0,0,0.08)";
  ctx.fillRect(0, 646, 1280, 2);

  // Light oak wooden floor with perspective plank lines
  const floorGrad = ctx.createLinearGradient(0, 680, 0, 960);
  floorGrad.addColorStop(0, "#c8af8c");
  floorGrad.addColorStop(1, "#b4966e");
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 680, 1280, 280);

  ctx.strokeStyle = "rgba(92, 66, 39, 0.16)";
  ctx.lineWidth = 1.5;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(640 + i * 95, 680);
    ctx.lineTo(640 + i * 230, 960);
    ctx.stroke();
  }
  for (let y = 710; y < 960; y += 44) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1280, y);
    ctx.stroke();
  }

  return canvas.toDataURL("image/jpeg", 0.92);
}

function buildWardrobeGroup(cfg) {
  const group = new THREE.Group();
  const preset = COLOR_PRESETS[cfg.color];

  const W = cfg.width / 100;
  const H = cfg.height / 100;
  const D = cfg.depth / 100;
  const plinthH = 0.08;
  const doorThick = 0.022;
  const bodyDepth = D - doorThick;

  const bodyMat = createWoodMaterial(cfg.color, "base");
  const slatMat = createWoodMaterial(cfg.color, "slat");
  const gapMat = new THREE.MeshStandardMaterial({ color: 0x1b1714, roughness: 0.9 });
  const plinthMat = new THREE.MeshStandardMaterial({
    color: preset.plinth,
    roughness: 0.85,
    metalness: 0.05,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: preset.handle,
    roughness: 0.28,
    metalness: 0.85,
  });

  // Soft floor shadow plane
  const shadowGeo = new THREE.PlaneGeometry(W * 1.45, D * 2.1);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.002, 0.02);
  group.add(shadowMesh);

  // Recessed plinth
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(W - 0.04, plinthH, D - 0.06),
    plinthMat
  );
  plinth.position.set(0, plinthH / 2, -0.02);
  group.add(plinth);

  // Main cabinet body
  const bodyH = H - plinthH;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(W, bodyH, bodyDepth),
    bodyMat
  );
  body.position.set(0, plinthH + bodyH / 2, -doorThick / 2);
  group.add(body);

  // Dark reveal backdrop just behind door seams
  const seamBack = new THREE.Mesh(
    new THREE.BoxGeometry(W - 0.01, bodyH - 0.01, 0.006),
    gapMat
  );
  seamBack.position.set(0, plinthH + bodyH / 2, bodyDepth / 2 - doorThick / 2 + 0.001);
  group.add(seamBack);

  // Doors count scales cleanly with width
  const doorCount = cfg.width <= 120 ? 2 : cfg.width >= 240 ? 4 : 3;
  const gap = 0.005;
  const doorW = (W - gap * (doorCount + 1)) / doorCount;
  const doorH = bodyH - 0.008;
  const doorZ = D / 2 - doorThick / 2;
  const doorCenterY = plinthH + bodyH / 2;

  for (let i = 0; i < doorCount; i++) {
    const cx = -W / 2 + gap + doorW / 2 + i * (doorW + gap);
    const isMirrorDoor =
      cfg.facade === "mirror" &&
      ((doorCount === 2 && i === 1) ||
        (doorCount === 3 && i === 1) ||
        (doorCount === 4 && (i === 1 || i === 2)));

    if (isMirrorDoor) {
      // Frame + mirror pane
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(doorW, doorH, doorThick),
        bodyMat
      );
      frame.position.set(cx, doorCenterY, doorZ);
      group.add(frame);

      const mirrorPane = new THREE.Mesh(
        new THREE.BoxGeometry(doorW - 0.05, doorH - 0.06, 0.004),
        getMirrorMaterial()
      );
      mirrorPane.position.set(cx, doorCenterY, doorZ + doorThick / 2 + 0.0015);
      group.add(mirrorPane);
    } else {
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(doorW, doorH, doorThick),
        bodyMat
      );
      door.position.set(cx, doorCenterY, doorZ);
      group.add(door);

      if (cfg.facade === "slatted") {
        const slatCount = Math.max(4, Math.round(doorW / 0.11));
        const margin = 0.038;
        const usable = doorW - margin * 2;
        const step = slatCount > 1 ? usable / (slatCount - 1) : 0;
        const slatGeo = new THREE.BoxGeometry(0.016, doorH - 0.04, 0.006);

        for (let s = 0; s < slatCount; s++) {
          const sx = cx - usable / 2 + s * step;
          const slat = new THREE.Mesh(slatGeo, slatMat);
          slat.position.set(sx, doorCenterY, doorZ + doorThick / 2 + 0.003);
          group.add(slat);
        }
      }
    }

    // Symmetrical vertical handles
    const handleOffset =
      i % 2 === 0 ? doorW / 2 - 0.045 : -doorW / 2 + 0.045;
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.015, Math.min(0.56, doorH * 0.28), 0.016),
      handleMat
    );
    handle.position.set(
      cx + handleOffset,
      Math.min(1.18, doorCenterY),
      D / 2 + 0.008
    );
    group.add(handle);
  }

  return group;
}

function detectPlatform() {
  const ua = navigator.userAgent || "";
  const android = /Android/i.test(ua);
  const appleMobile =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return { android, appleMobile };
}

function buildAndroidIntentUrl() {
  const absoluteGlb = new URL("./models/wardrobe.glb", window.location.href).href;
  const fallback = encodeURIComponent(window.location.href);
  const encodedGlb = encodeURIComponent(absoluteGlb);
  return `intent://arvr.google.com/scene-viewer/1.0?file=${encodedGlb}&mode=ar_preferred&resizable=false&title=${encodeURIComponent(
    "Шкаф «Орех»"
  )}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${fallback};end;`;
}

function initApp() {
  const stageEl = document.getElementById("stage");
  const canvas = document.getElementById("three-canvas");
  const roomPhotoEl = document.getElementById("room-photo");
  const photoHintEl = document.getElementById("photo-hint");
  const photoControlsEl = document.getElementById("photo-controls");
  const specPillEl = document.getElementById("spec-pill");

  const configPanel = document.getElementById("config-panel");
  const nichePanel = document.getElementById("niche-panel");
  const modeTabs = Array.from(document.querySelectorAll(".mode-tab"));

  const primaryFitBtn = document.getElementById("primary-fit-btn");
  const nativeArBtn = document.getElementById("native-ar-btn");
  const iosAnchor = document.getElementById("ios-ar-anchor");
  const arDesktopSheet = document.getElementById("ar-desktop-sheet");
  const copyLinkBtn = document.getElementById("copy-link-btn");
  const closeSheetBtn = document.getElementById("close-sheet-btn");
  const statusToast = document.getElementById("status-toast");

  const photoInput = document.getElementById("photo-input");
  const galleryInput = document.getElementById("gallery-input");
  const cameraPhotoBtn = document.getElementById("camera-photo-btn");
  const galleryPhotoBtn = document.getElementById("gallery-photo-btn");
  const savePhotoBtn = document.getElementById("save-photo-btn");
  const photoScaleInput = document.getElementById("photo-scale");
  const photoRotateInput = document.getElementById("photo-rotate");

  const demoRoomUrl = buildDemoRoomDataUrl();
  roomPhotoEl.src = demoRoomUrl;

  // Three.js scene setup with transparent background for seamless photo compositing
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 30);

  // Studio 3-point architectural lighting
  const hemiLight = new THREE.HemisphereLight(0xfffaf2, 0x8e7e6c, 1.35);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.9);
  keyLight.position.set(2.8, 4.5, 4.2);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdce8f5, 0.75);
  fillLight.position.set(-3.5, 2.2, 2.5);
  scene.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xffffff, 0.45);
  rimLight.position.set(0.5, 3.8, -3.5);
  scene.add(rimLight);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 2.0;
  controls.maxDistance = 7.5;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;

  let wardrobeGroup = null;

  function showToast(text) {
    statusToast.textContent = text;
    statusToast.hidden = !text;
  }

  function updateSpecPill() {
    const colorName = COLOR_PRESETS[state.color].label;
    specPillEl.textContent = `${state.width} × ${state.height} × ${state.depth} см · ${colorName}`;
  }

  function applyWardrobeTransform() {
    if (!wardrobeGroup) return;

    if (state.mode === "photo") {
      wardrobeGroup.position.set(state.photo.x, state.photo.y, 0);
      wardrobeGroup.scale.setScalar(state.photo.scale);
      wardrobeGroup.rotation.y = (state.photo.yawDeg * Math.PI) / 180;
    } else {
      wardrobeGroup.position.set(0, 0, 0);
      wardrobeGroup.scale.setScalar(1);
      wardrobeGroup.rotation.y = 0;
    }
  }

  function rebuildWardrobe() {
    if (wardrobeGroup) {
      scene.remove(wardrobeGroup);
      wardrobeGroup.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          obj.geometry.dispose();
        }
      });
    }

    wardrobeGroup = buildWardrobeGroup(state);
    scene.add(wardrobeGroup);
    applyWardrobeTransform();
    updateSpecPill();

    if (state.mode !== "photo") {
      const h = state.height / 100;
      const maxSpan = Math.max(state.width / 100, h);
      controls.target.set(0, h * 0.48, 0);
      const dist = maxSpan * 1.65 + 0.55;
      camera.position.set(dist * 0.38, h * 0.54, dist);
      controls.update();
    }
  }

  function syncModeUI() {
    const isPhoto = state.mode === "photo";
    const isNiche = state.mode === "niche";

    modeTabs.forEach((tab) => {
      const active = tab.dataset.mode === state.mode;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    stageEl.classList.toggle("is-photo-mode", isPhoto);
    roomPhotoEl.hidden = !isPhoto;
    photoHintEl.hidden = !isPhoto;
    photoControlsEl.hidden = !isPhoto;

    configPanel.hidden = isNiche;
    nichePanel.hidden = !isNiche;
    primaryFitBtn.textContent = isPhoto ? "Вернуться к 3D-обзору" : "Примерить на фото стены";

    if (isPhoto) {
      controls.enabled = false;
      const h = state.height / 100;
      camera.position.set(0, h * 0.5, 4.5);
      camera.lookAt(0, h * 0.45, 0);
      if (state.photo.y === 0 && !state.photo.hasUserPhoto) {
        state.photo.y = -0.18;
      }
      applyWardrobeTransform();
    } else {
      controls.enabled = true;
      const h = state.height / 100;
      const maxSpan = Math.max(state.width / 100, h);
      const dist = maxSpan * 1.65 + 0.55;
      controls.target.set(0, h * 0.48, 0);
      camera.position.set(dist * 0.38, h * 0.54, dist);
      applyWardrobeTransform();
      controls.update();
    }

    resizeStage();
  }

  function resizeStage() {
    const rect = stageEl.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  new ResizeObserver(resizeStage).observe(stageEl);

  // Pointer drag + pinch gestures in Photo Mode
  const activePointers = new Map();
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let lastSinglePos = null;

  function distanceBetween(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (state.mode !== "photo") return;
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      lastSinglePos = { x: e.clientX, y: e.clientY };
    } else if (activePointers.size === 2) {
      const [p1, p2] = Array.from(activePointers.values());
      pinchStartDist = distanceBetween(p1, p2);
      pinchStartScale = state.photo.scale;
      lastSinglePos = null;
    }
  });

  canvas.addEventListener("pointermove", (e) => {
    if (state.mode !== "photo" || !activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1 && lastSinglePos) {
      const dx = e.clientX - lastSinglePos.x;
      const dy = e.clientY - lastSinglePos.y;
      lastSinglePos = { x: e.clientX, y: e.clientY };

      const stageH = Math.max(240, stageEl.clientHeight);
      const worldPerPx = 3.2 / stageH;
      state.photo.x = Math.max(-2.2, Math.min(2.2, state.photo.x + dx * worldPerPx));
      state.photo.y = Math.max(-1.4, Math.min(1.4, state.photo.y - dy * worldPerPx));
      applyWardrobeTransform();
    } else if (activePointers.size === 2 && pinchStartDist > 0) {
      const [p1, p2] = Array.from(activePointers.values());
      const dist = distanceBetween(p1, p2);
      const nextScale = Math.max(0.55, Math.min(1.65, pinchStartScale * (dist / pinchStartDist)));
      state.photo.scale = nextScale;
      photoScaleInput.value = nextScale.toFixed(2);
      applyWardrobeTransform();
    }
  });

  function releasePointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 1) {
      lastSinglePos = Array.from(activePointers.values())[0];
    } else {
      lastSinglePos = null;
    }
  }

  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);

  photoScaleInput.addEventListener("input", () => {
    state.photo.scale = Number(photoScaleInput.value);
    applyWardrobeTransform();
  });

  photoRotateInput.addEventListener("input", () => {
    state.photo.yawDeg = Number(photoRotateInput.value);
    applyWardrobeTransform();
  });

  function loadSelectedPhoto(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        roomPhotoEl.src = reader.result;
        state.photo.hasUserPhoto = true;
        state.photo.x = 0;
        state.photo.y = -0.15;
        state.photo.scale = 1;
        state.photo.yawDeg = 0;
        photoScaleInput.value = "1";
        photoRotateInput.value = "0";
        applyWardrobeTransform();
        showToast("");
      }
    };
    reader.readAsDataURL(file);
  }

  cameraPhotoBtn.addEventListener("click", () => photoInput.click());
  galleryPhotoBtn.addEventListener("click", () => galleryInput.click());
  photoInput.addEventListener("change", () => loadSelectedPhoto(photoInput.files?.[0]));
  galleryInput.addEventListener("change", () => loadSelectedPhoto(galleryInput.files?.[0]));

  // Save composite photo (room wall photo + 3D wardrobe + clean spec badge)
  savePhotoBtn.addEventListener("click", async () => {
    const outCanvas = document.createElement("canvas");
    const w = canvas.width;
    const h = canvas.height;
    outCanvas.width = w;
    outCanvas.height = h;
    const ctx = outCanvas.getContext("2d");

    // Draw room photo using exact object-fit: cover projection
    if (roomPhotoEl.naturalWidth > 0 && roomPhotoEl.naturalHeight > 0) {
      const imgW = roomPhotoEl.naturalWidth;
      const imgH = roomPhotoEl.naturalHeight;
      const scale = Math.max(w / imgW, h / imgH);
      const drawW = imgW * scale;
      const drawH = imgH * scale;
      const offsetX = (w - drawW) / 2;
      const offsetY = (h - drawH) / 2;
      ctx.drawImage(roomPhotoEl, offsetX, offsetY, drawW, drawH);
    } else {
      ctx.fillStyle = "#e8e2d8";
      ctx.fillRect(0, 0, w, h);
    }

    // Ensure fresh WebGL frame and composite on top
    renderer.render(scene, camera);
    ctx.drawImage(canvas, 0, 0, w, h);

    // Subtle spec badge in top-left corner
    const colorName = COLOR_PRESETS[state.color].label;
    const badgeText = `Шкаф · ${colorName} · ${FACADE_LABELS[state.facade]} · ${state.width}×${state.height}×${state.depth} см`;
    const fontSize = Math.max(14, Math.round(w * 0.018));
    ctx.font = `600 ${fontSize}px sans-serif`;
    const textW = ctx.measureText(badgeText).width;
    const padX = fontSize * 0.9;
    const boxW = textW + padX * 2;
    const boxH = fontSize * 2.1;

    ctx.fillStyle = "rgba(26, 24, 22, 0.72)";
    ctx.beginPath();
    ctx.roundRect(18, 18, boxW, boxH, boxH / 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.fillText(badgeText, 18 + padX, 18 + fontSize * 1.4);

    outCanvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], "shkaf-primerka.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Примерка шкафа" });
          return;
        } catch {
          // user cancelled or share unsupported, fall back to download
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "shkaf-primerka.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      showToast("Фото примерки сохранено.");
    }, "image/png");
  });

  // Top mode switching & CTA
  modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      state.mode = tab.dataset.mode;
      arDesktopSheet.hidden = true;
      showToast("");
      syncModeUI();
    });
  });

  primaryFitBtn.addEventListener("click", () => {
    state.mode = state.mode === "photo" ? "3d" : "photo";
    arDesktopSheet.hidden = true;
    showToast("");
    syncModeUI();
  });

  // Native AR 1:1 router
  nativeArBtn.addEventListener("click", () => {
    const { android, appleMobile } = detectPlatform();
    if (appleMobile) {
      iosAnchor.click();
    } else if (android) {
      window.location.href = buildAndroidIntentUrl();
    } else {
      arDesktopSheet.hidden = !arDesktopSheet.hidden;
    }
  });

  copyLinkBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Ссылка скопирована — откройте её на телефоне для AR 1:1.");
    } catch {
      showToast("Скопируйте адрес из адресной строки и откройте на телефоне.");
    }
  });

  closeSheetBtn.addEventListener("click", () => {
    arDesktopSheet.hidden = true;
  });

  // Configurator chip handlers
  function bindChipGroup(selector, attr, key, isNumber = false) {
    const buttons = Array.from(document.querySelectorAll(selector));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = isNumber ? Number(btn.dataset[attr]) : btn.dataset[attr];
        state[key] = val;
        buttons.forEach((b) => b.classList.toggle("is-active", b === btn));
        rebuildWardrobe();
        evaluateNiche();
      });
    });
  }

  bindChipGroup("[data-color]", "color", "color", false);
  bindChipGroup("[data-facade]", "facade", "facade", false);
  bindChipGroup("[data-width]", "width", "width", true);
  bindChipGroup("[data-height]", "height", "height", true);
  bindChipGroup("[data-depth]", "depth", "depth", true);

  // Smart Niche Fit Checker
  const nicheW = document.getElementById("niche-width");
  const nicheH = document.getElementById("niche-height");
  const nicheD = document.getElementById("niche-depth");
  const fillNicheBtn = document.getElementById("fill-niche-example");
  const nicheResult = document.getElementById("niche-result");
  const nicheVerdict = document.getElementById("niche-verdict");
  const nicheBadges = document.getElementById("niche-badges");
  const autoFitWidthBtn = document.getElementById("auto-fit-width");

  function renderAxisBadge(label, avail, need) {
    const diff = avail - need;
    const span = document.createElement("span");
    span.className = `axis-badge ${diff >= 0 ? "ok" : "bad"}`;
    span.textContent =
      diff >= 0
        ? `${label}: +${diff} см запас`
        : `${label}: не хватает ${Math.abs(diff)} см`;
    return span;
  }

  function evaluateNiche() {
    const w = Number(nicheW.value);
    const h = Number(nicheH.value);
    const d = Number(nicheD.value);

    if (!w || !h || !d) {
      nicheResult.hidden = true;
      return;
    }

    const fits = w >= state.width && h >= state.height && d >= state.depth;
    nicheVerdict.className = `niche-verdict ${fits ? "fits" : "no-fit"}`;
    nicheVerdict.textContent = fits
      ? `Отлично! Шкаф ${state.width} × ${state.height} × ${state.depth} см помещается.`
      : `Шкаф ${state.width} × ${state.height} × ${state.depth} см не помещается по отмеченным размерам.`;

    nicheBadges.innerHTML = "";
    nicheBadges.appendChild(renderAxisBadge("Ширина", w, state.width));
    nicheBadges.appendChild(renderAxisBadge("Высота", h, state.height));
    nicheBadges.appendChild(renderAxisBadge("Глубина", d, state.depth));

    const bestWidth = [...WIDTH_OPTIONS].reverse().find((opt) => opt <= w);
    if (!fits && bestWidth && bestWidth !== state.width) {
      autoFitWidthBtn.dataset.targetWidth = String(bestWidth);
      autoFitWidthBtn.textContent = `Подобрать подходящую ширину (${bestWidth} см)`;
      autoFitWidthBtn.hidden = false;
    } else {
      autoFitWidthBtn.hidden = true;
    }

    nicheResult.hidden = false;
  }

  [nicheW, nicheH, nicheD].forEach((input) => {
    input.addEventListener("input", evaluateNiche);
  });

  fillNicheBtn.addEventListener("click", () => {
    nicheW.value = "185";
    nicheH.value = "245";
    nicheD.value = "65";
    evaluateNiche();
  });

  autoFitWidthBtn.addEventListener("click", () => {
    const target = Number(autoFitWidthBtn.dataset.targetWidth);
    if (!target) return;
    state.width = target;
    document.querySelectorAll("[data-width]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.width) === target);
    });
    rebuildWardrobe();
    evaluateNiche();
  });

  // Initial setup + animation loop
  rebuildWardrobe();
  syncModeUI();
  resizeStage();

  function animate() {
    requestAnimationFrame(animate);
    if (controls.enabled) {
      controls.update();
    }
    renderer.render(scene, camera);
  }
  animate();
}

initApp();
