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
  model: "loft",
  width: 180,
  height: 240,
  depth: 60,
  room: {
    width: 260,
    height: 265,
    depth: 80,
  },
  camera: {
    active: false,
    stream: null,
  },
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

function drawCoverMedia(ctx, mediaEl, srcW, srcH, dstW, dstH) {
  const coverScale = Math.max(dstW / srcW, dstH / srcH);
  const drawW = srcW * coverScale;
  const drawH = srcH * coverScale;
  const dx = (dstW - drawW) / 2;
  const dy = (dstH - drawH) / 2;
  ctx.drawImage(mediaEl, dx, dy, drawW, drawH);
}

function initApp() {
  const stageEl = document.getElementById("stage");
  const roomPhotoEl = document.getElementById("room-photo");
  const cameraVideoEl = document.getElementById("camera-video");
  const wardrobeItemEl = document.getElementById("wardrobe-stage-item");
  const wardrobeShadowEl = document.getElementById("wardrobe-shadow");
  const wardrobePerspEl = document.getElementById("wardrobe-perspective");
  const wardrobeImgEl = document.getElementById("wardrobe-img");
  const wardrobeDimTagEl = document.getElementById("wardrobe-dim-tag");

  const specPillEl = document.getElementById("spec-pill");
  const startCameraOverlay = document.getElementById("start-camera-overlay");
  const cameraToggleBtn = document.getElementById("camera-toggle-btn");

  const roomWInput = document.getElementById("room-width");
  const roomHInput = document.getElementById("room-height");
  const roomDInput = document.getElementById("room-depth");
  const roomFitBanner = document.getElementById("room-fit-banner");
  const roomFitText = document.getElementById("room-fit-text");
  const autoFitWidthBtn = document.getElementById("auto-fit-width");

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
  let cameraStarting = false;

  function showToast(text) {
    statusToast.textContent = text;
    statusToast.hidden = !text;
  }

  function updateSpecPill(fitTag = "") {
    const modelInfo = MODELS[state.model];
    const dims = `${state.width} × ${state.height} × ${state.depth} см`;
    wardrobeDimTagEl.textContent = dims;
    specPillEl.textContent = fitTag ? `${modelInfo.label} · ${dims} · ${fitTag}` : `${modelInfo.label} · ${dims}`;
  }

  function layoutWardrobe() {
    const stageH = Math.max(260, stageEl.clientHeight);
    const stageW = Math.max(260, stageEl.clientWidth);
    const natW = wardrobeImgEl.naturalWidth || 700;
    const natH = wardrobeImgEl.naturalHeight || 780;
    const aspect = natW / natH;

    const refRoomH = state.room.height >= 120 ? state.room.height : 265;
    const heightRatio = Math.max(0.38, Math.min(0.82, (state.height / refRoomH) * 0.64));
    const targetHeightPx = stageH * heightRatio;
    const targetWidthPx = Math.min(stageW * 0.9, targetHeightPx * aspect * (state.width / 180));

    wardrobeItemEl.style.width = `${targetWidthPx.toFixed(1)}px`;
    wardrobeImgEl.style.height = `${targetHeightPx.toFixed(1)}px`;

    const depthRatio = state.depth === 45 ? 0.82 : 1.0;
    wardrobeShadowEl.style.height = `${Math.round(22 * depthRatio)}px`;

    wardrobeItemEl.style.transform = `translate(-50%, ${state.photo.offsetY.toFixed(1)}px) translateX(${state.photo.offsetX.toFixed(1)}px) scale(${state.photo.scale.toFixed(3)})`;
    wardrobePerspEl.style.transform = `perspective(1100px) rotateY(${state.photo.angle}deg)`;
    wardrobeImgEl.style.filter = `brightness(${state.photo.light}) contrast(${1 + (state.photo.light - 1) * 0.12}) drop-shadow(0 10px 18px rgba(24, 18, 14, 0.18))`;
  }

  function evaluateRoomFit() {
    const roomW = Number(roomWInput.value) || 0;
    const roomH = Number(roomHInput.value) || 0;
    const roomD = Number(roomDInput.value) || 0;
    state.room.width = roomW;
    state.room.height = roomH;
    state.room.depth = roomD;

    if (roomW <= 0 || roomH <= 0 || roomD <= 0) {
      roomFitBanner.className = "room-fit-banner";
      roomFitText.textContent = "Введите ширину, высоту и глубину комнаты в см.";
      autoFitWidthBtn.hidden = true;
      updateSpecPill("");
      layoutWardrobe();
      return;
    }

    const dw = roomW - state.width;
    const dh = roomH - state.height;
    const dd = roomD - state.depth;
    const fits = dw >= 0 && dh >= 0 && dd >= 0;

    if (fits) {
      roomFitBanner.className = "room-fit-banner is-ok";
      roomFitText.textContent = `Помещается · запас: ширина +${dw} см, высота +${dh} см, глубина +${dd} см`;
      autoFitWidthBtn.hidden = true;
      updateSpecPill("помещается");
    } else {
      const issues = [];
      if (dw < 0) issues.push(`ширина −${Math.abs(dw)} см`);
      if (dh < 0) issues.push(`высота −${Math.abs(dh)} см`);
      if (dd < 0) issues.push(`глубина −${Math.abs(dd)} см`);
      roomFitBanner.className = "room-fit-banner is-err";
      roomFitText.textContent = `Не помещается (${issues.join(", ")})`;

      const bestWidth = [...WIDTH_OPTIONS].reverse().find((opt) => opt <= roomW);
      if (dw < 0 && bestWidth && bestWidth !== state.width) {
        autoFitWidthBtn.dataset.targetWidth = String(bestWidth);
        autoFitWidthBtn.textContent = `Подобрать ширину (${bestWidth} см)`;
        autoFitWidthBtn.hidden = false;
      } else {
        autoFitWidthBtn.hidden = true;
      }
      updateSpecPill("не помещается");
    }

    layoutWardrobe();
  }

  function stopCamera() {
    if (state.camera.stream) {
      state.camera.stream.getTracks().forEach((track) => track.stop());
    }
    state.camera.stream = null;
    state.camera.active = false;
    cameraVideoEl.srcObject = null;
    cameraVideoEl.hidden = true;
    roomPhotoEl.hidden = false;
    startCameraOverlay.hidden = false;
    stageEl.classList.remove("is-camera-live");
    cameraToggleBtn.textContent = "Включить камеру";
    layoutWardrobe();
  }

  async function startCamera() {
    if (state.camera.active || cameraStarting) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      showToast("Камера недоступна — разрешите доступ в браузере или выберите фото из галереи");
      return;
    }

    cameraStarting = true;
    showToast("Включаем камеру...");

    let stream = null;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch (err) {
        if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
          throw err;
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      state.camera.stream = stream;
      state.camera.active = true;
      cameraVideoEl.srcObject = stream;
      cameraVideoEl.hidden = false;
      roomPhotoEl.hidden = true;
      startCameraOverlay.hidden = true;
      stageEl.classList.add("is-camera-live");
      cameraToggleBtn.textContent = "Выкл. камеру";

      try {
        await cameraVideoEl.play();
      } catch {
        // Ignore Safari autoplay promise quirks when muted/playsinline is already set
      }

      layoutWardrobe();
      showToast("Наведите камеру на стену и двигайте шкаф пальцем.");
    } catch {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      stopCamera();
      showToast("Камера недоступна — разрешите доступ в браузере или выберите фото из галереи");
    } finally {
      cameraStarting = false;
    }
  }

  function toggleCamera() {
    if (state.camera.active) {
      stopCamera();
      showToast("Камера выключена.");
    } else {
      startCamera();
    }
  }

  startCameraOverlay.addEventListener("click", toggleCamera);
  cameraToggleBtn.addEventListener("click", toggleCamera);

  window.addEventListener("pagehide", stopCamera);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.camera.active) {
      stopCamera();
    }
  });

  new ResizeObserver(layoutWardrobe).observe(stageEl);
  wardrobeImgEl.addEventListener("load", layoutWardrobe);

  // Gesture controls on stage (1-finger drag + 2-finger pinch)
  const activePointers = new Map();
  let lastSingle = null;
  let pinchStartDist = 0;
  let pinchStartScale = 1;

  function dist2(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  stageEl.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, a, label, input")) return;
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
    if (!activePointers.has(e.pointerId)) return;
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

    if (state.camera.active) {
      stopCamera();
    }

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
      layoutWardrobe();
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

  // Capture live camera frame or room photo + wardrobe snapshot
  savePhotoBtn.addEventListener("click", async () => {
    const stageRect = stageEl.getBoundingClientRect();
    const imgRect = wardrobeImgEl.getBoundingClientRect();
    const dpr = 2;

    const outCanvas = document.createElement("canvas");
    outCanvas.width = Math.round(stageRect.width * dpr);
    outCanvas.height = Math.round(stageRect.height * dpr);
    const ctx = outCanvas.getContext("2d");

    const hasLiveVideo =
      state.camera.active && cameraVideoEl.videoWidth > 0 && cameraVideoEl.videoHeight > 0;

    if (hasLiveVideo) {
      drawCoverMedia(
        ctx,
        cameraVideoEl,
        cameraVideoEl.videoWidth,
        cameraVideoEl.videoHeight,
        outCanvas.width,
        outCanvas.height
      );
    } else if (roomPhotoEl.naturalWidth > 0 && roomPhotoEl.naturalHeight > 0) {
      drawCoverMedia(
        ctx,
        roomPhotoEl,
        roomPhotoEl.naturalWidth,
        roomPhotoEl.naturalHeight,
        outCanvas.width,
        outCanvas.height
      );
    } else {
      ctx.fillStyle = "#ece7df";
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    }

    const wx = (imgRect.left - stageRect.left) * dpr;
    const wy = (imgRect.top - stageRect.top) * dpr;
    const ww = imgRect.width * dpr;
    const wh = imgRect.height * dpr;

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

    if (wardrobeImgEl.complete && wardrobeImgEl.naturalWidth > 0) {
      ctx.save();
      ctx.filter = `brightness(${state.photo.light}) contrast(${1 + (state.photo.light - 1) * 0.12})`;
      ctx.drawImage(wardrobeImgEl, wx, wy, ww, wh);
      ctx.restore();
    }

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
      showToast("Снимок примерки сохранён.");
    }, "image/png");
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
      showToast("Ссылка скопирована — откройте её на телефоне.");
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
      evaluateRoomFit();
    });
  });

  // Dimension chip handlers
  function bindDimensionGroup(selector, attr, key) {
    const buttons = Array.from(document.querySelectorAll(selector));
    buttons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state[key] = Number(btn.dataset[attr]);
        buttons.forEach((b) => b.classList.toggle("is-active", b === btn));
        evaluateRoomFit();
      });
    });
  }

  bindDimensionGroup("[data-width]", "width", "width");
  bindDimensionGroup("[data-height]", "height", "height");
  bindDimensionGroup("[data-depth]", "depth", "depth");

  [roomWInput, roomHInput, roomDInput].forEach((input) => {
    input.addEventListener("input", evaluateRoomFit);
  });

  autoFitWidthBtn.addEventListener("click", () => {
    const target = Number(autoFitWidthBtn.dataset.targetWidth);
    if (!target) return;
    state.width = target;
    document.querySelectorAll("[data-width]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.width) === target);
    });
    evaluateRoomFit();
  });

  initAccessGate(layoutWardrobe);
  evaluateRoomFit();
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
