const ACCESS_CODE = "K6V_bCvoQg6ckWN07pp8XwHrL_ju6PqJ";
const ACCESS_STORAGE_KEY = "shkaf_access_v1";
const WIDTH_OPTIONS = [120, 150, 180, 200, 240];

const MODELS = {
  loft: {
    label: "Лофт с подсветкой",
    src: "./assets/wardrobe-loft.png",
    glb: "./models/wardrobe-loft.glb",
  },
  cream: {
    label: "Кашемир и латунь",
    src: "./assets/wardrobe-cream.png",
    glb: "./models/wardrobe-cream.glb",
  },
  walnut: {
    label: "Орех реечный",
    src: "./assets/wardrobe-walnut.png",
    glb: "./models/wardrobe-walnut.glb",
  },
  oak: {
    label: "Дуб с зеркалом",
    src: "./assets/wardrobe-oak.png",
    glb: "./models/wardrobe-oak.glb",
  },
  graphite: {
    label: "Графит",
    src: "./assets/wardrobe-graphite.png",
    glb: "./models/wardrobe-graphite.glb",
  },
};

const state = {
  mode: "photo", // "photo" | "catalog" | "niche"
  model: "loft",
  width: 180,
  height: 240,
  depth: 60,
  photo: {
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    angle: 0,
    light: 1,
    hasUserPhoto: false,
  },
};

function detectPlatform() {
  const ua = navigator.userAgent || "";
  const android = /Android/i.test(ua);
  const appleMobile =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return { android, appleMobile };
}

function buildAndroidIntentUrl() {
  const glbPath = MODELS[state.model].glb || "./models/wardrobe.glb";
  const absoluteGlb = new URL(glbPath, window.location.href).href;
  const fallback = encodeURIComponent(window.location.href);
  const encodedGlb = encodeURIComponent(absoluteGlb);
  const title = encodeURIComponent(MODELS[state.model].label);
  return `intent://arvr.google.com/scene-viewer/1.0?file=${encodedGlb}&mode=ar_preferred&resizable=false&title=${title}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${fallback};end;`;
}

function initApp() {
  const stageEl = document.getElementById("stage");
  const roomPhotoEl = document.getElementById("room-photo");
  const wardrobeItemEl = document.getElementById("wardrobe-stage-item");
  const wardrobeShadowEl = document.getElementById("wardrobe-shadow");
  const wardrobePerspEl = document.getElementById("wardrobe-perspective");
  const wardrobeImgEl = document.getElementById("wardrobe-img");

  const specPillEl = document.getElementById("spec-pill");
  const photoHintEl = document.getElementById("photo-hint");
  const photoControlsEl = document.getElementById("photo-controls");
  const configPanel = document.getElementById("config-panel");
  const nichePanel = document.getElementById("niche-panel");
  const modeTabs = Array.from(document.querySelectorAll(".mode-tab"));

  const nativeArBtn = document.getElementById("native-ar-btn");
  const iosAnchor = document.getElementById("ios-ar-anchor");
  const arDesktopSheet = document.getElementById("ar-desktop-sheet");
  const copyLinkBtn = document.getElementById("copy-link-btn");
  const closeSheetBtn = document.getElementById("close-sheet-btn");
  const statusToast = document.getElementById("status-toast");

  const photoInput = document.getElementById("photo-input");
  const galleryInput = document.getElementById("gallery-input");
  const savePhotoBtn = document.getElementById("save-photo-btn");
  const scaleInput = document.getElementById("photo-scale");
  const angleInput = document.getElementById("photo-angle");
  const lightInput = document.getElementById("photo-light");

  let activeRoomObjectUrl = null;

  function showToast(text) {
    statusToast.textContent = text;
    statusToast.hidden = !text;
  }

  function updateSpecPill() {
    const modelInfo = MODELS[state.model];
    specPillEl.textContent = `${modelInfo.label} · ${state.width} × ${state.height} × ${state.depth} см`;
  }

  function layoutWardrobe() {
    const stageH = Math.max(260, stageEl.clientHeight);
    const stageW = Math.max(260, stageEl.clientWidth);
    const natW = wardrobeImgEl.naturalWidth || 700;
    const natH = wardrobeImgEl.naturalHeight || 780;
    const aspect = natW / natH;

    const targetHeightPx =
      (state.mode === "photo" ? stageH * 0.56 : stageH * 0.78) * (state.height / 240);
    const targetWidthPx = Math.min(stageW * 0.88, targetHeightPx * aspect * (state.width / 180));

    wardrobeItemEl.style.width = `${targetWidthPx.toFixed(1)}px`;
    wardrobeImgEl.style.height = `${targetHeightPx.toFixed(1)}px`;

    // Depth adjusts contact shadow spread subtly
    const depthRatio = state.depth === 45 ? 0.82 : 1.0;
    wardrobeShadowEl.style.height = `${Math.round(22 * depthRatio)}px`;

    if (state.mode === "photo") {
      wardrobeItemEl.style.transform = `translate(-50%, ${state.photo.offsetY.toFixed(1)}px) translateX(${state.photo.offsetX.toFixed(1)}px) scale(${state.photo.scale.toFixed(3)})`;
      wardrobePerspEl.style.transform = `perspective(1100px) rotateY(${state.photo.angle}deg)`;
      wardrobeImgEl.style.filter = `brightness(${state.photo.light}) contrast(${1 + (state.photo.light - 1) * 0.12}) drop-shadow(0 10px 18px rgba(24, 18, 14, 0.16))`;
    } else {
      wardrobeItemEl.style.transform = "translate(-50%, 0)";
      wardrobePerspEl.style.transform = "none";
      wardrobeImgEl.style.filter = "drop-shadow(0 14px 24px rgba(24, 18, 14, 0.16))";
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

    layoutWardrobe();
  }

  new ResizeObserver(layoutWardrobe).observe(stageEl);
  wardrobeImgEl.addEventListener("load", layoutWardrobe);

  // Gesture controls on stage in Photo mode (1-finger drag + 2-finger pinch)
  const activePointers = new Map();
  let lastSingle = null;
  let pinchStartDist = 0;
  let pinchStartScale = 1;

  function dist2(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  stageEl.addEventListener("pointerdown", (e) => {
    if (state.mode !== "photo") return;
    e.preventDefault();
    stageEl.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      lastSingle = { x: e.clientX, y: e.clientY };
    } else if (activePointers.size === 2) {
      const [p1, p2] = Array.from(activePointers.values());
      pinchStartDist = dist2(p1, p2);
      pinchStartScale = state.photo.scale;
      lastSingle = null;
    }
  });

  stageEl.addEventListener("pointermove", (e) => {
    if (state.mode !== "photo" || !activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1 && lastSingle) {
      const dx = e.clientX - lastSingle.x;
      const dy = e.clientY - lastSingle.y;
      lastSingle = { x: e.clientX, y: e.clientY };

      const maxX = stageEl.clientWidth * 0.42;
      const maxY = stageEl.clientHeight * 0.35;
      state.photo.offsetX = Math.max(-maxX, Math.min(maxX, state.photo.offsetX + dx));
      state.photo.offsetY = Math.max(-maxY, Math.min(maxY, state.photo.offsetY + dy));
      layoutWardrobe();
    } else if (activePointers.size === 2 && pinchStartDist > 0) {
      const [p1, p2] = Array.from(activePointers.values());
      const nextDist = dist2(p1, p2);
      const nextScale = Math.max(0.45, Math.min(1.75, pinchStartScale * (nextDist / pinchStartDist)));
      state.photo.scale = nextScale;
      scaleInput.value = nextScale.toFixed(2);
      layoutWardrobe();
    }
  });

  function clearPointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 1) {
      lastSingle = Array.from(activePointers.values())[0];
    } else {
      lastSingle = null;
    }
  }

  stageEl.addEventListener("pointerup", clearPointer);
  stageEl.addEventListener("pointercancel", clearPointer);

  scaleInput.addEventListener("input", () => {
    state.photo.scale = Number(scaleInput.value);
    layoutWardrobe();
  });

  angleInput.addEventListener("input", () => {
    state.photo.angle = Number(angleInput.value);
    layoutWardrobe();
  });

  lightInput.addEventListener("input", () => {
    state.photo.light = Number(lightInput.value);
    layoutWardrobe();
  });

  function setRoomPhotoObjectUrl(nextUrl) {
    if (activeRoomObjectUrl) {
      URL.revokeObjectURL(activeRoomObjectUrl);
    }
    activeRoomObjectUrl = nextUrl;
    roomPhotoEl.src = nextUrl;
  }

  function decodeFileViaImageElement(file) {
    return new Promise((resolve, reject) => {
      const tempUrl = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(tempUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(tempUrl);
        reject(new Error("Image decode failed"));
      };
      img.src = tempUrl;
    });
  }

  async function downscalePhotoToObjectUrl(file) {
    const MAX_SIDE = 1600;
    let source = null;

    try {
      if (typeof createImageBitmap === "function") {
        source = await createImageBitmap(file, { imageOrientation: "from-image" });
      }
    } catch {
      source = null;
    }

    if (!source) {
      source = await decodeFileViaImageElement(file);
    }

    const srcW = source.width || source.naturalWidth || 0;
    const srcH = source.height || source.naturalHeight || 0;
    if (!srcW || !srcH) {
      if (typeof source.close === "function") source.close();
      throw new Error("Empty image dimensions");
    }

    const ratio = Math.min(1, MAX_SIDE / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * ratio));
    const dstH = Math.max(1, Math.round(srcH * ratio));

    const offscreen = document.createElement("canvas");
    offscreen.width = dstW;
    offscreen.height = dstH;
    const ctx = offscreen.getContext("2d");
    ctx.drawImage(source, 0, 0, dstW, dstH);

    if (typeof source.close === "function") {
      source.close();
    }

    const blob = await new Promise((resolve) =>
      offscreen.toBlob((b) => resolve(b), "image/jpeg", 0.88)
    );
    if (!blob) {
      return URL.createObjectURL(file);
    }
    return URL.createObjectURL(blob);
  }

  async function loadWallPhoto(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;

    showToast("Загружаем фото...");
    try {
      let nextUrl;
      try {
        nextUrl = await downscalePhotoToObjectUrl(file);
      } catch {
        nextUrl = URL.createObjectURL(file);
      }

      await new Promise((resolve, reject) => {
        const onLoad = () => {
          roomPhotoEl.removeEventListener("load", onLoad);
          roomPhotoEl.removeEventListener("error", onErr);
          resolve();
        };
        const onErr = () => {
          roomPhotoEl.removeEventListener("load", onLoad);
          roomPhotoEl.removeEventListener("error", onErr);
          reject(new Error("roomPhoto load error"));
        };
        roomPhotoEl.addEventListener("load", onLoad);
        roomPhotoEl.addEventListener("error", onErr);
        setRoomPhotoObjectUrl(nextUrl);
      });

      state.photo.hasUserPhoto = true;
      state.photo.offsetX = 0;
      state.photo.offsetY = 0;
      state.photo.scale = 1;
      state.photo.angle = 0;
      state.photo.light = 1;
      scaleInput.value = "1";
      angleInput.value = "0";
      lightInput.value = "1";
      state.mode = "photo";
      syncModeUI();
      showToast("Фото стены загружено — двигайте шкаф пальцем.");
    } catch {
      showToast("Не удалось открыть это фото. Попробуйте обычное фото JPG/PNG из галереи.");
    } finally {
      if (inputEl) {
        inputEl.value = "";
      }
    }
  }

  photoInput.addEventListener("change", () => loadWallPhoto(photoInput));
  galleryInput.addEventListener("change", () => loadWallPhoto(galleryInput));

  // Save photorealistic composite image (room wall photo + shadow + lighting-matched wardrobe)
  savePhotoBtn.addEventListener("click", async () => {
    const stageRect = stageEl.getBoundingClientRect();
    const imgRect = wardrobeImgEl.getBoundingClientRect();
    const dpr = 2;

    const outCanvas = document.createElement("canvas");
    outCanvas.width = Math.round(stageRect.width * dpr);
    outCanvas.height = Math.round(stageRect.height * dpr);
    const ctx = outCanvas.getContext("2d");

    // Draw room background with exact object-fit: cover mapping
    if (roomPhotoEl.naturalWidth > 0 && roomPhotoEl.naturalHeight > 0) {
      const rw = roomPhotoEl.naturalWidth;
      const rh = roomPhotoEl.naturalHeight;
      const coverScale = Math.max(outCanvas.width / rw, outCanvas.height / rh);
      const drawW = rw * coverScale;
      const drawH = rh * coverScale;
      const dx = (outCanvas.width - drawW) / 2;
      const dy = (outCanvas.height - drawH) / 2;
      ctx.drawImage(roomPhotoEl, dx, dy, drawW, drawH);
    } else {
      ctx.fillStyle = "#ece7df";
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    }

    const wx = (imgRect.left - stageRect.left) * dpr;
    const wy = (imgRect.top - stageRect.top) * dpr;
    const ww = imgRect.width * dpr;
    const wh = imgRect.height * dpr;

    // Draw elliptical soft contact shadow on the floor directly beneath wardrobe
    ctx.save();
    const shadowCx = wx + ww / 2;
    const shadowCy = wy + wh - 2 * dpr;
    const shadowRx = ww * 0.52;
    const shadowRy = 11 * dpr;
    const grad = ctx.createRadialGradient(shadowCx, shadowCy, shadowRy * 0.2, shadowCx, shadowCy, shadowRx);
    grad.addColorStop(0, "rgba(22, 16, 12, 0.38)");
    grad.addColorStop(0.55, "rgba(22, 16, 12, 0.14)");
    grad.addColorStop(1, "rgba(22, 16, 12, 0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(shadowCx, shadowCy, shadowRx, shadowRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Draw photorealistic wardrobe with matched brightness/contrast
    if (wardrobeImgEl.complete && wardrobeImgEl.naturalWidth > 0) {
      ctx.save();
      ctx.filter = `brightness(${state.photo.light}) contrast(${1 + (state.photo.light - 1) * 0.12})`;
      ctx.drawImage(wardrobeImgEl, wx, wy, ww, wh);
      ctx.restore();
    }

    // Subtle spec badge
    const badgeText = `${MODELS[state.model].label} · ${state.width} × ${state.height} × ${state.depth} см`;
    const fontSize = Math.max(13, Math.round(outCanvas.width * 0.017));
    ctx.font = `600 ${fontSize}px sans-serif`;
    const textW = ctx.measureText(badgeText).width;
    const padX = fontSize * 0.9;
    const boxW = textW + padX * 2;
    const boxH = fontSize * 2.1;

    ctx.fillStyle = "rgba(26, 24, 22, 0.72)";
    ctx.beginPath();
    ctx.roundRect(16 * dpr, 16 * dpr, boxW, boxH, boxH / 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.fillText(badgeText, 16 * dpr + padX, 16 * dpr + fontSize * 1.38);

    outCanvas.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], "shkaf-primerka.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: "Примерка шкафа" });
          return;
        } catch {
          // fallback to download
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

  // Top mode switching
  modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      state.mode = tab.dataset.mode;
      arDesktopSheet.hidden = true;
      showToast("");
      syncModeUI();
    });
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

  // Model / finish selector
  const modelBtns = Array.from(document.querySelectorAll("[data-model]"));
  modelBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.model;
      state.model = key;
      modelBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
      wardrobeImgEl.src = MODELS[key].src;
      wardrobeImgEl.alt = MODELS[key].label;
      updateSpecPill();
      evaluateNiche();
    });
  });

  // Dimension chip handlers
  function bindDimensionGroup(selector, attr, key) {
    const buttons = Array.from(document.querySelectorAll(selector));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state[key] = Number(btn.dataset[attr]);
        buttons.forEach((b) => b.classList.toggle("is-active", b === btn));
        updateSpecPill();
        layoutWardrobe();
        evaluateNiche();
      });
    });
  }

  bindDimensionGroup("[data-width]", "width", "width");
  bindDimensionGroup("[data-height]", "height", "height");
  bindDimensionGroup("[data-depth]", "depth", "depth");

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
    updateSpecPill();
    layoutWardrobe();
    evaluateNiche();
  });

  initAccessGate(layoutWardrobe);
  updateSpecPill();
  syncModeUI();
}

function readStoredAccess() {
  try {
    return window.localStorage.getItem(ACCESS_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveStoredAccess(value) {
  try {
    window.localStorage.setItem(ACCESS_STORAGE_KEY, value);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

function initAccessGate(onUnlocked) {
  const accessGate = document.getElementById("access-gate");
  const accessForm = document.getElementById("access-form");
  const accessInput = document.getElementById("access-code-input");
  const accessError = document.getElementById("access-error");
  if (!accessGate || !accessForm || !accessInput || !accessError) return;

  function unlock() {
    accessError.hidden = true;
    accessGate.hidden = true;
    document.body.classList.remove("is-locked");
    requestAnimationFrame(() => onUnlocked());
  }

  const params = new URLSearchParams(window.location.search);
  const queryCode = params.get("code");
  if (queryCode && queryCode.trim() === ACCESS_CODE) {
    saveStoredAccess(ACCESS_CODE);
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete("code");
      if (window.history && typeof window.history.replaceState === "function") {
        window.history.replaceState(null, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
      }
    } catch {
      // Ignore history rewrite failures
    }
    unlock();
    return;
  }

  if (readStoredAccess() === ACCESS_CODE) {
    unlock();
    return;
  }

  accessInput.addEventListener("input", () => {
    accessError.hidden = true;
  });

  accessForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (accessInput.value.trim() === ACCESS_CODE) {
      saveStoredAccess(ACCESS_CODE);
      accessInput.value = "";
      unlock();
      return;
    }
    accessError.hidden = false;
    accessInput.focus();
  });
}

initApp();
