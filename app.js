const WIDTH_OPTIONS = [120, 150, 180, 200, 240];

const MODELS = {
  walnut: {
    label: "Орех реечный",
    src: "./assets/wardrobe-walnut.png",
  },
  oak: {
    label: "Дуб с зеркалом",
    src: "./assets/wardrobe-oak.png",
  },
  white: {
    label: "Белый матовый",
    src: "./assets/wardrobe-white.png",
  },
  graphite: {
    label: "Графит",
    src: "./assets/wardrobe-graphite.png",
  },
};

const state = {
  mode: "photo", // "photo" | "catalog" | "niche"
  model: "walnut",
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
  const absoluteGlb = new URL("./models/wardrobe.glb", window.location.href).href;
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
  const scaleInput = document.getElementById("photo-scale");
  const angleInput = document.getElementById("photo-angle");
  const lightInput = document.getElementById("photo-light");

  function showToast(text) {
    statusToast.textContent = text;
    statusToast.hidden = !text;
  }

  function updateSpecPill() {
    const modelInfo = MODELS[state.model];
    specPillEl.textContent = `${modelInfo.label} · ${state.width} × ${state.height} × ${state.depth} см`;
  }

  function getBaseWardrobeWidthPx() {
    const stageH = Math.max(260, stageEl.clientHeight);
    const stageW = Math.max(260, stageEl.clientWidth);
    const natW = wardrobeImgEl.naturalWidth || 700;
    const natH = wardrobeImgEl.naturalHeight || 780;
    const aspect = natW / natH;

    // Height proportional to configured height (240cm is reference height)
    const targetBaseHeight =
      state.mode === "photo"
        ? stageH * 0.56 * (state.height / 240)
        : stageH * 0.80 * (state.height / 240);

    // Width scaled cleanly against configured width relative to 180cm
    const rawW = targetBaseHeight * aspect * (state.width / 180);
    return Math.min(stageW * 0.86, rawW);
  }

  function layoutWardrobe() {
    const stageH = Math.max(260, stageEl.clientHeight);
    const baseWidthPx = getBaseWardrobeWidthPx();
    wardrobeItemEl.style.width = `${baseWidthPx.toFixed(1)}px`;

    // Depth adjusts contact shadow spread subtly
    const depthRatio = state.depth === 45 ? 0.82 : 1.0;
    wardrobeShadowEl.style.height = `${Math.round(22 * depthRatio)}px`;

    if (state.mode === "photo") {
      // Default vertical alignment places bottom plinth right on the oak floor of demo-room.png
      const defaultOffsetY = stageH * 0.08;
      const totalY = defaultOffsetY + state.photo.offsetY;
      wardrobeItemEl.style.transform = `translate(-50%, calc(-50% + ${totalY.toFixed(1)}px)) translateX(${state.photo.offsetX.toFixed(1)}px) scale(${state.photo.scale.toFixed(3)})`;
      wardrobePerspEl.style.transform = `perspective(1100px) rotateY(${state.photo.angle}deg)`;
      wardrobeImgEl.style.filter = `brightness(${state.photo.light}) contrast(${1 + (state.photo.light - 1) * 0.12}) drop-shadow(0 10px 18px rgba(24, 18, 14, 0.16))`;
    } else {
      wardrobeItemEl.style.transform = "translate(-50%, -50%)";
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
    primaryFitBtn.textContent = isPhoto ? "Фото своей стены" : "Примерить на фото стены";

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

  function loadWallPhoto(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        roomPhotoEl.src = reader.result;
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
        showToast("");
      }
    };
    reader.readAsDataURL(file);
  }

  cameraPhotoBtn.addEventListener("click", () => photoInput.click());
  galleryPhotoBtn.addEventListener("click", () => galleryInput.click());
  photoInput.addEventListener("change", () => loadWallPhoto(photoInput.files?.[0]));
  galleryInput.addEventListener("change", () => loadWallPhoto(galleryInput.files?.[0]));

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
    arDesktopSheet.hidden = true;
    showToast("");
    if (state.mode === "photo") {
      photoInput.click();
    } else {
      state.mode = "photo";
      syncModeUI();
    }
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

  updateSpecPill();
  syncModeUI();
}

initApp();
