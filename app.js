import {
  createRoomPreview3D,
  createLiveCameraAR3D,
  parseCustomGlbBuffer,
} from "./wardrobe3d.js";
import { isWebXrArSupported, createWebXrArController } from "./webxr-ar.js";

const ACCESS_CODE = "K6V_bCvoQg6ckWN07pp8XwHrL_ju6PqJ";
const ACCESS_STORAGE_KEY = "shkaf_access_v1";
const MEASUREMENTS_STORAGE_KEY = "wardrobe-measurements-v1";
const WIDTH_OPTIONS = [120, 150, 180, 200, 240];

const MODELS = {
  shk276: {
    label: "Шкаф-купе SHK-276",
    shortLabel: "SHK-276",
    src: "./assets/facade/kupe.png",
    glb: "./assets/shk276/wardrobe.glb",
    fixedDims: { width: 220, height: 235, depth: 66 },
  },
  ledger: {
    label: "Шкаф-купе «Ясень тёмный»",
    shortLabel: "Ясень тёмный",
    src: "./assets/facade/kupe.png",
    glb: "./assets/ledger/wardrobe.glb",
    fixedDims: { width: 150, height: 200, depth: 57 },
  },
  nightstand: {
    label: "Тумба прикроватная",
    shortLabel: "Тумба",
    src: "./assets/facade/kupe.png",
    glb: "./assets/nightstand/wardrobe.glb",
    fixedDims: { width: 50, height: 55, depth: 45 },
  },
  kupe: {
    label: "Шкаф-купе",
    shortLabel: "Шкаф-купе",
    src: "./assets/facade/kupe.png",
    glb: "./models/wardrobe-kupe.glb",
  },
  walnut: {
    label: "Шкаф «Орех»",
    shortLabel: "Орех",
    src: "./assets/facade/walnut.png",
    glb: "./models/wardrobe-walnut.glb",
  },
  loft: {
    label: "Шкаф «Лофт с подсветкой»",
    shortLabel: "Лофт с подсветкой",
    src: "./assets/facade/loft.png",
    glb: "./models/wardrobe-loft.glb",
  },
  cream: {
    label: "Шкаф «Кашемир и латунь»",
    shortLabel: "Кашемир и латунь",
    src: "./assets/facade/cream.png",
    glb: "./models/wardrobe-cream.glb",
  },
  oak: {
    label: "Шкаф «Дуб с зеркалом»",
    shortLabel: "Дуб с зеркалом",
    src: "./assets/facade/oak.png",
    glb: "./models/wardrobe-oak.glb",
  },
  graphite: {
    label: "Шкаф «Графит»",
    shortLabel: "Графит",
    src: "./assets/facade/graphite.png",
    glb: "./models/wardrobe-graphite.glb",
  },
};

const state = {
  model: "shk276",
  width: 220,
  height: 235,
  depth: 66,
  roomW: 360,
  roomH: 260,
  roomL: 420,
  nicheW: 240,
  nicheH: 250,
  nicheD: 70,
  viewMode: "room",
  yawDeg: 23,
  zoomFactor: 1,
  fits: true,
  customTemplate: null,
  ar: {
    open: false,
    frozen: false,
    showGuides: true,
    stream: null,
    distM: 3.4,
    wallAngleDeg: 0,
  },
};

function detectAppleMobile() {
  const ua = navigator.userAgent || "";
  return (
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function readStoredMeasurements() {
  try {
    const raw = window.sessionStorage.getItem(MEASUREMENTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveStoredMeasurements() {
  try {
    window.sessionStorage.setItem(
      MEASUREMENTS_STORAGE_KEY,
      JSON.stringify({
        model: state.model,
        width: state.width,
        height: state.height,
        depth: state.depth,
        roomW: state.roomW,
        roomH: state.roomH,
        roomL: state.roomL,
        nicheW: state.nicheW,
        nicheH: state.nicheH,
        nicheD: state.nicheD,
        viewMode: state.viewMode,
        yawDeg: state.yawDeg,
        zoomFactor: state.zoomFactor,
      })
    );
  } catch {
    // Ignore storage errors
  }
}

function initApp() {
  const headingEl = document.getElementById("wardrobe-heading");
  const dimsLineEl = document.getElementById("wardrobe-dims-line");
  const sizeDetailsEl = document.querySelector(".wardrobe-size-details");
  const sizeDetailsSummary = document.querySelector(".wardrobe-size-details summary");

  const formEl = document.getElementById("measurements-form");
  const roomWInput = document.getElementById("room-width");
  const roomHInput = document.getElementById("room-height");
  const roomLInput = document.getElementById("room-length");
  const nicheWInput = document.getElementById("niche-width");
  const nicheHInput = document.getElementById("niche-height");
  const nicheDInput = document.getElementById("niche-depth");
  const formErrorEl = document.getElementById("form-error");

  const fitResultEl = document.getElementById("fit-result");
  const fitVerdictEl = document.getElementById("fit-verdict");
  const fitLinesEl = document.getElementById("fit-lines");
  const autoFitWidthBtn = document.getElementById("auto-fit-width");

  const viewModeSelect = document.getElementById("view-mode");
  const roomCanvasEl = document.getElementById("room-3d-canvas");
  const roomCaptionEl = document.getElementById("room-caption");
  const rotationSlider = document.getElementById("rotation-slider");
  const yawValueEl = document.getElementById("yaw-value");
  const zoomSlider = document.getElementById("zoom-slider");
  const zoomValueEl = document.getElementById("zoom-value");

  const openCameraBtn = document.getElementById("open-camera-btn");
  const arModalEl = document.getElementById("ar-modal");
  const cameraVideoEl = document.getElementById("camera-video");
  const arWallPhotoEl = document.getElementById("ar-wall-photo");
  const arCanvasEl = document.getElementById("ar-3d-canvas");
  const closeCameraBtn = document.getElementById("close-camera-btn");
  const arFitPillEl = document.getElementById("ar-fit-pill");
  const toggleGuidesBtn = document.getElementById("toggle-guides-btn");
  const arHintBannerEl = document.getElementById("ar-hint-banner");
  const statusToast = document.getElementById("status-toast");

  const arDistSlider = document.getElementById("ar-dist-slider");
  const arDistLabel = document.getElementById("ar-dist-label");
  const arAngleSlider = document.getElementById("ar-angle-slider");
  const arAngleLabel = document.getElementById("ar-angle-label");
  const arResetBtn = document.getElementById("ar-reset-btn");
  const arFreezeBtn = document.getElementById("ar-freeze-btn");
  const savePhotoBtn = document.getElementById("save-photo-btn");
  const photoInput = document.getElementById("photo-input");
  const galleryInput = document.getElementById("gallery-input");
  const arCaptureLabel = document.getElementById("ar-capture-label");
  const nativeArBtn = document.getElementById("native-ar-btn");
  const nativeArNote = document.getElementById("native-ar-note");
  const iosArAnchor = document.getElementById("ios-ar-anchor");
  const logoutBtn = document.getElementById("logout-btn");

  const customGlbInput = document.getElementById("custom-glb-input");
  const customGlbStatus = document.getElementById("custom-glb-status");
  const customModelBtn = document.getElementById("custom-model-btn");
  const customModelLabel = document.getElementById("custom-model-label");

  const xrOverlayEl = document.getElementById("xr-overlay");
  const xrExitBtn = document.getElementById("xr-exit-btn");
  const xrStatusPill = document.getElementById("xr-status-pill");
  const xrNicheBtn = document.getElementById("xr-niche-btn");
  const xrPlaceBtn = document.getElementById("xr-place-btn");
  const xrPlacedActions = document.getElementById("xr-placed-actions");
  const xrRotLeftBtn = document.getElementById("xr-rot-left");
  const xrRotRightBtn = document.getElementById("xr-rot-right");
  const xrCloserBtn = document.getElementById("xr-closer-btn");
  const xrFartherBtn = document.getElementById("xr-farther-btn");
  const xrRepositionBtn = document.getElementById("xr-reposition-btn");

  const modelBtns = Array.from(document.querySelectorAll("[data-model]"));
  const arModelBtns = Array.from(document.querySelectorAll("[data-ar-model]"));

  let activeWallObjectUrl = null;
  let toastTimer = 0;
  let nativeArAvailable = true;
  let webXrSupported = false;

  function getActiveModelInfo() {
    if (state.model === "custom" && state.customTemplate) {
      return {
        label: state.customTemplate.name,
        shortLabel: state.customTemplate.name,
        src: "",
      };
    }
    return MODELS[state.model] || MODELS.shk276;
  }

  // Restore saved session measurements if available
  const saved = readStoredMeasurements();
  if (saved) {
    if (MODELS[saved.model]) state.model = saved.model;
    if (MODELS[state.model]?.fixedDims) {
      Object.assign(state, MODELS[state.model].fixedDims);
    } else {
      if (saved.width) state.width = Number(saved.width);
      if (saved.height) state.height = Number(saved.height);
      if (saved.depth) state.depth = Number(saved.depth);
    }
    if (saved.roomW) roomWInput.value = String(saved.roomW);
    if (saved.roomH) roomHInput.value = String(saved.roomH);
    if (saved.roomL) roomLInput.value = String(saved.roomL);
    if (saved.nicheW) nicheWInput.value = String(saved.nicheW);
    if (saved.nicheH) nicheHInput.value = String(saved.nicheH);
    if (saved.nicheD) nicheDInput.value = String(saved.nicheD);
    if (saved.viewMode === "niche" || saved.viewMode === "room") {
      state.viewMode = saved.viewMode;
      viewModeSelect.value = saved.viewMode;
    }
    if (typeof saved.yawDeg === "number") {
      state.yawDeg = saved.yawDeg;
      rotationSlider.value = String(saved.yawDeg);
      yawValueEl.textContent = `${saved.yawDeg}°`;
    }
    if (typeof saved.zoomFactor === "number" && saved.zoomFactor >= 0.6 && saved.zoomFactor <= 2.4) {
      state.zoomFactor = saved.zoomFactor;
      const pct = Math.round(saved.zoomFactor * 100);
      if (zoomSlider) zoomSlider.value = String(pct);
      if (zoomValueEl) zoomValueEl.textContent = `${pct}%`;
    }
  }

  const room3D = createRoomPreview3D(roomCanvasEl, {
    onYawChange(nextYaw) {
      state.yawDeg = nextYaw;
      rotationSlider.value = String(nextYaw);
      yawValueEl.textContent = `${nextYaw}°`;
      saveStoredMeasurements();
    },
    onZoomChange(nextZoom) {
      state.zoomFactor = nextZoom;
      const pct = Math.round(nextZoom * 100);
      if (zoomSlider) zoomSlider.value = String(pct);
      if (zoomValueEl) zoomValueEl.textContent = `${pct}%`;
      saveStoredMeasurements();
    },
  });

  const ar3D = createLiveCameraAR3D(arCanvasEl, {
    onDistanceChange(distM) {
      state.ar.distM = distM;
      arDistSlider.value = distM.toFixed(1);
      arDistLabel.textContent = `${distM.toFixed(1)} м`;
    },
    onWallAngleChange(deg) {
      state.ar.wallAngleDeg = deg;
      arAngleSlider.value = String(Math.round(deg));
      arAngleLabel.textContent = `${Math.round(deg)}°`;
    },
  });

  function showArToast(text, timeoutMs = 4500) {
    clearTimeout(toastTimer);
    statusToast.textContent = text;
    statusToast.hidden = !text;
    if (arHintBannerEl) {
      arHintBannerEl.hidden = Boolean(text);
    }
    if (text && timeoutMs > 0) {
      toastTimer = window.setTimeout(() => {
        statusToast.hidden = true;
        if (arHintBannerEl) {
          arHintBannerEl.hidden = false;
        }
      }, timeoutMs);
    }
  }

  function syncActiveButtons() {
    modelBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.model === state.model));
    arModelBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.arModel === state.model));
    document.querySelectorAll("[data-width]").forEach((b) => {
      b.classList.toggle("is-active", Number(b.dataset.width) === state.width);
    });
    document.querySelectorAll("[data-height]").forEach((b) => {
      b.classList.toggle("is-active", Number(b.dataset.height) === state.height);
    });
    document.querySelectorAll("[data-depth]").forEach((b) => {
      b.classList.toggle("is-active", Number(b.dataset.depth) === state.depth);
    });

    const info = getActiveModelInfo();
    const dimsText = `${state.width} × ${state.height} × ${state.depth} см`;
    headingEl.textContent = info.label;
    dimsLineEl.textContent = info.fixedDims
      ? `${dimsText} (заводской размер 3D)`
      : dimsText;
    if (sizeDetailsEl) {
      sizeDetailsEl.hidden = Boolean(info.fixedDims);
    }
    if (sizeDetailsSummary) {
      sizeDetailsSummary.textContent = `Изменить габариты самого шкафа (${dimsText})`;
    }
  }

  function buildSceneSpecs() {
    return {
      modelKey: state.model,
      modelSrc: getActiveModelInfo().src,
      customTemplate: state.customTemplate,
      wardrobeW: state.width,
      wardrobeH: state.height,
      wardrobeD: state.depth,
      roomW: state.roomW,
      roomH: state.roomH,
      roomL: state.roomL,
      nicheW: state.nicheW,
      nicheH: state.nicheH,
      nicheD: state.nicheD,
      fits: state.fits,
      viewMode: state.viewMode,
      yawDeg: state.yawDeg,
      zoomFactor: state.zoomFactor,
    };
  }

  function validateAndApply({ strict = false } = {}) {
    const fields = [
      { el: roomWInput, label: "Ширина стены", min: 100 },
      { el: roomHInput, label: "Высота потолка", min: 150 },
      { el: roomLInput, label: "Длина комнаты", min: 100 },
      { el: nicheWInput, label: "Ширина места под шкаф", min: 50 },
      { el: nicheHInput, label: "Высота места под шкаф", min: 100 },
      { el: nicheDInput, label: "Глубина места под шкаф", min: 30 },
    ];

    for (const f of fields) {
      const val = Number(f.el.value);
      if (!val || val < f.min) {
        if (strict) {
          formErrorEl.textContent = `Заполните поле «${f.label}» в сантиметрах (не менее ${f.min} см).`;
          formErrorEl.hidden = false;
          f.el.focus();
        }
        return false;
      }
    }

    formErrorEl.hidden = true;
    state.roomW = Math.round(Number(roomWInput.value));
    state.roomH = Math.round(Number(roomHInput.value));
    state.roomL = Math.round(Number(roomLInput.value));
    state.nicheW = Math.round(Number(nicheWInput.value));
    state.nicheH = Math.round(Number(nicheHInput.value));
    state.nicheD = Math.round(Number(nicheDInput.value));

    // Also compare against actual room bounds if niche was entered larger than room
    const effW = Math.min(state.roomW, state.nicheW);
    const effH = Math.min(state.roomH, state.nicheH);
    const effD = Math.min(state.roomL, state.nicheD);

    const dw = effW - state.width;
    const dh = effH - state.height;
    const dd = effD - state.depth;
    state.fits = dw >= 0 && dh >= 0 && dd >= 0;

    fitResultEl.className = `fit-result ${state.fits ? "is-ok" : "is-err"}`;
    fitVerdictEl.textContent = state.fits
      ? "По размерам шкаф помещается."
      : "Шкаф не помещается по указанным размерам.";

    const fmtLine = (axisName, diff) =>
      diff >= 0
        ? `По ${axisName} — запас ${diff} см`
        : `По ${axisName} — не хватает ${Math.abs(diff)} см`;

    fitLinesEl.innerHTML = "";
    for (const text of [
      fmtLine("ширине", dw),
      fmtLine("высоте", dh),
      fmtLine("глубине", dd),
    ]) {
      const li = document.createElement("li");
      li.textContent = text;
      fitLinesEl.appendChild(li);
    }

    const bestWidth = [...WIDTH_OPTIONS].reverse().find((opt) => opt <= effW);
    if (!getActiveModelInfo().fixedDims && dw < 0 && bestWidth && bestWidth !== state.width) {
      autoFitWidthBtn.dataset.targetWidth = String(bestWidth);
      autoFitWidthBtn.textContent = `Подобрать подходящую ширину (${bestWidth} см)`;
      autoFitWidthBtn.hidden = false;
    } else {
      autoFitWidthBtn.hidden = true;
    }

    roomCaptionEl.textContent =
      state.viewMode === "niche"
        ? `Ниша ${state.nicheW} × ${state.nicheH} × ${state.nicheD} см. Пунктиром показаны границы места под шкаф.`
        : `Комната ${state.roomW} × ${state.roomH} × ${state.roomL} см и шкаф показаны в одном масштабе 1:1.`;

    arFitPillEl.className = `hud-pill hud-fit ${state.fits ? "is-ok" : "is-err"}`;
    arFitPillEl.textContent = state.fits
      ? `Помещается · ${state.width}×${state.height}×${state.depth} см`
      : `Тесно (${dw < 0 ? `шир ${dw}` : dh < 0 ? `выс ${dh}` : `глуб ${dd}`} см)`;

    syncActiveButtons();
    describeNativeAr();
    saveStoredMeasurements();

    const specs = buildSceneSpecs();
    room3D.update(specs);
    if (state.ar.open) {
      ar3D.updateSpecs(specs);
    }
    return true;
  }

  formEl.addEventListener("submit", (e) => {
    e.preventDefault();
    validateAndApply({ strict: true });
  });

  [roomWInput, roomHInput, roomLInput, nicheWInput, nicheHInput, nicheDInput].forEach((input) => {
    input.addEventListener("input", () => {
      formErrorEl.hidden = true;
      validateAndApply({ strict: false });
    });
  });

  autoFitWidthBtn.addEventListener("click", () => {
    const target = Number(autoFitWidthBtn.dataset.targetWidth);
    if (!target) return;
    state.width = target;
    validateAndApply({ strict: false });
  });

  viewModeSelect.addEventListener("change", () => {
    state.viewMode = viewModeSelect.value;
    validateAndApply({ strict: false });
  });

  rotationSlider.addEventListener("input", () => {
    state.yawDeg = Number(rotationSlider.value);
    yawValueEl.textContent = `${state.yawDeg}°`;
    room3D.update({ yawDeg: state.yawDeg });
    saveStoredMeasurements();
  });

  if (zoomSlider) {
    zoomSlider.addEventListener("input", () => {
      const pct = Number(zoomSlider.value);
      state.zoomFactor = pct / 100;
      if (zoomValueEl) zoomValueEl.textContent = `${pct}%`;
      room3D.update({ zoomFactor: state.zoomFactor });
      saveStoredMeasurements();
    });
  }

  function selectModel(modelKey) {
    if (modelKey === "custom") {
      if (!state.customTemplate) return;
      state.model = "custom";
      validateAndApply({ strict: false });
      return;
    }
    if (!MODELS[modelKey]) return;
    const prevFixed = Boolean(MODELS[state.model]?.fixedDims);
    state.model = modelKey;
    if (MODELS[modelKey].fixedDims) {
      Object.assign(state, MODELS[modelKey].fixedDims);
    } else if (prevFixed) {
      state.width = 180;
      state.height = 240;
      state.depth = 60;
    }
    validateAndApply({ strict: false });
  }

  modelBtns.forEach((btn) => {
    btn.addEventListener("click", () => selectModel(btn.dataset.model));
  });

  arModelBtns.forEach((btn) => {
    btn.addEventListener("click", () => selectModel(btn.dataset.arModel));
  });

  function bindWardrobeDim(selector, attr, key) {
    document.querySelectorAll(selector).forEach((btn) => {
      btn.addEventListener("click", () => {
        state[key] = Number(btn.dataset[attr]);
        validateAndApply({ strict: false });
      });
    });
  }

  bindWardrobeDim("[data-width]", "width", "width");
  bindWardrobeDim("[data-height]", "height", "height");
  bindWardrobeDim("[data-depth]", "depth", "depth");

  // Live Camera 3D AR Modal
  function stopCameraStream() {
    if (state.ar.stream) {
      state.ar.stream.getTracks().forEach((t) => t.stop());
      state.ar.stream = null;
    }
    cameraVideoEl.srcObject = null;
    cameraVideoEl.hidden = true;
  }

  function resetFreezeUi() {
    state.ar.frozen = false;
    if (arFreezeBtn) {
      arFreezeBtn.textContent = "Зафиксировать стену";
      arFreezeBtn.classList.remove("is-frozen");
    }
  }

  async function toggleFreezeWall() {
    if (state.ar.frozen) {
      resetFreezeUi();
      if (state.ar.stream) {
        arWallPhotoEl.hidden = true;
        cameraVideoEl.hidden = false;
        try {
          await cameraVideoEl.play();
        } catch {}
        showArToast("Живая камера снова включена.", 2500);
      } else {
        openArModal();
      }
      return;
    }

    if (!state.ar.stream || !cameraVideoEl.videoWidth || !cameraVideoEl.videoHeight) {
      showArToast("Камера не активна — выберите фото стены кнопкой «Из галереи».", 3500);
      return;
    }

    const c = document.createElement("canvas");
    c.width = cameraVideoEl.videoWidth;
    c.height = cameraVideoEl.videoHeight;
    c.getContext("2d").drawImage(cameraVideoEl, 0, 0, c.width, c.height);

    const blob = await new Promise((resolve) => c.toBlob((b) => resolve(b), "image/jpeg", 0.92));
    if (!blob) return;

    const nextUrl = URL.createObjectURL(blob);
    if (activeWallObjectUrl) {
      URL.revokeObjectURL(activeWallObjectUrl);
    }
    activeWallObjectUrl = nextUrl;

    await new Promise((resolve) => {
      const done = () => {
        arWallPhotoEl.removeEventListener("load", done);
        arWallPhotoEl.removeEventListener("error", done);
        resolve();
      };
      arWallPhotoEl.addEventListener("load", done);
      arWallPhotoEl.addEventListener("error", done);
      arWallPhotoEl.src = nextUrl;
    });

    cameraVideoEl.pause();
    cameraVideoEl.hidden = true;
    arWallPhotoEl.hidden = false;
    state.ar.frozen = true;
    if (arFreezeBtn) {
      arFreezeBtn.textContent = "Живая камера";
      arFreezeBtn.classList.add("is-frozen");
    }
    showArToast(
      "Стена зафиксирована! Опустите телефон, подгоните шкаф к стене и нажмите «Сохранить фото».",
      5500
    );
  }

  async function openArModal({ fallbackReason = "" } = {}) {
    if (!validateAndApply({ strict: true })) return;

    resetFreezeUi();

    // Request camera immediately inside the user gesture before any other awaits (required on mobile Safari/Chrome)
    const canUseCamera =
      Boolean(navigator.mediaDevices) && typeof navigator.mediaDevices.getUserMedia === "function";
    let cameraPromise = null;
    if (canUseCamera) {
      cameraPromise = navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        })
        .catch((err) => {
          if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
            throw err;
          }
          return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        });
    }

    state.ar.open = true;
    arModalEl.hidden = false;
    document.body.classList.add("ar-open");

    const initialDist = await ar3D.start({
      ...buildSceneSpecs(),
      showGuides: state.ar.showGuides,
    });
    state.ar.distM = initialDist;
    arDistSlider.value = initialDist.toFixed(1);
    arDistLabel.textContent = `${initialDist.toFixed(1)} м`;
    arAngleSlider.value = "0";
    arAngleLabel.textContent = "0°";

    if (!cameraPromise) {
      arCaptureLabel.hidden = false;
      showArToast("Камера недоступна в этом браузере — откройте сайт в Chrome/Safari или загрузите фото стены снизу.", 0);
      return;
    }

    showArToast("Включаем камеру...", 2500);
    let stream = null;
    try {
      stream = await cameraPromise;

      if (!state.ar.open) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      state.ar.stream = stream;
      arWallPhotoEl.hidden = true;
      cameraVideoEl.srcObject = stream;
      cameraVideoEl.hidden = false;
      arCaptureLabel.hidden = true;
      try {
        await cameraVideoEl.play();
      } catch {
        // Ignore autoplay promise quirks when muted + playsinline are set
      }
      showArToast(
        fallbackReason || "Совместите линию пола с плинтусом и нажмите «Зафиксировать стену».",
        5000
      );
    } catch (err) {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      stopCameraStream();
      arCaptureLabel.hidden = false;
      const errName = err && err.name ? err.name : "";
      let msg = "Не удалось включить камеру — проверьте разрешения браузера или загрузите фото стены снизу.";
      if (errName === "NotAllowedError" || errName === "PermissionDeniedError") {
        msg = "Доступ к камере запрещён. Нажмите на значок замка в адресной строке и разрешите камеру (или загрузите фото снизу).";
      } else if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        msg = "Камера не найдена на этом устройстве. Загрузите фото стены кнопкой «Из галереи» снизу.";
      } else if (errName === "NotReadableError" || errName === "TrackStartError") {
        msg = "Камера занята другим приложением. Закройте другие программы с камерой и попробуйте снова.";
      }
      showArToast(msg, 0);
    }
  }

  function closeArModal() {
    state.ar.open = false;
    resetFreezeUi();
    ar3D.stop();
    stopCameraStream();
    arWallPhotoEl.hidden = true;
    arModalEl.hidden = true;
    document.body.classList.remove("ar-open");
    showArToast("", 0);
    room3D.render();
  }

  openCameraBtn.addEventListener("click", () => openArModal());
  closeCameraBtn.addEventListener("click", closeArModal);
  if (arFreezeBtn) arFreezeBtn.addEventListener("click", toggleFreezeWall);

  window.addEventListener("pagehide", () => {
    if (state.ar.open) closeArModal();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.ar.stream) {
      stopCameraStream();
    }
  });

  toggleGuidesBtn.addEventListener("click", () => {
    state.ar.showGuides = !state.ar.showGuides;
    toggleGuidesBtn.textContent = state.ar.showGuides ? "Разметка: ВКЛ" : "Разметка: ВЫКЛ";
    ar3D.setShowGuides(state.ar.showGuides);
  });

  arDistSlider.addEventListener("input", () => {
    const dist = Number(arDistSlider.value);
    state.ar.distM = dist;
    arDistLabel.textContent = `${dist.toFixed(1)} м`;
    ar3D.setDistance(dist);
  });

  arAngleSlider.addEventListener("input", () => {
    const deg = Number(arAngleSlider.value);
    state.ar.wallAngleDeg = deg;
    arAngleLabel.textContent = `${deg}°`;
    ar3D.setWallAngle(deg);
  });

  arResetBtn.addEventListener("click", () => {
    arAngleSlider.value = "0";
    arAngleLabel.textContent = "0°";
    ar3D.resetPlacement();
  });

  // Custom 3D model upload (.glb) for the furniture maker
  if (customGlbInput) {
    customGlbInput.addEventListener("change", async () => {
      const file = customGlbInput.files?.[0];
      if (!file) return;
      customGlbStatus.classList.remove("is-err");
      customGlbStatus.textContent = "Загружаем 3D-модель...";
      customGlbStatus.hidden = false;
      try {
        const buffer = await file.arrayBuffer();
        const parsed = await parseCustomGlbBuffer(buffer, file.name);
        state.customTemplate = parsed;
        state.model = "custom";
        state.width = parsed.widthCm;
        state.height = parsed.heightCm;
        state.depth = parsed.depthCm;
        customModelLabel.textContent = parsed.name;
        customModelBtn.hidden = false;
        customGlbStatus.textContent = `Загружено: ${parsed.name} (${parsed.widthCm} × ${parsed.heightCm} × ${parsed.depthCm} см)`;
        validateAndApply({ strict: false });
      } catch {
        customGlbStatus.classList.add("is-err");
        customGlbStatus.textContent =
          "Не удалось прочитать файл. Загрузите корректный бинарный 3D-файл .glb.";
      } finally {
        customGlbInput.value = "";
      }
    });
  }

  // WebXR World-Tracked AR Controller (Android Chrome)
  const webXrAr = createWebXrArController({
    overlayEl: xrOverlayEl,
    statusEl: xrStatusPill,
    onPlacedChange(placed) {
      if (xrPlaceBtn) xrPlaceBtn.hidden = placed;
      if (xrPlacedActions) xrPlacedActions.hidden = !placed;
    },
    onSessionEnd() {
      room3D.render();
    },
  });

  if (xrExitBtn) xrExitBtn.addEventListener("click", () => webXrAr.stop());
  if (xrPlaceBtn) xrPlaceBtn.addEventListener("click", () => webXrAr.placeAtReticle());
  if (xrRepositionBtn) xrRepositionBtn.addEventListener("click", () => webXrAr.resetPlacement());
  if (xrRotLeftBtn) xrRotLeftBtn.addEventListener("click", () => webXrAr.rotateBy(-15));
  if (xrRotRightBtn) xrRotRightBtn.addEventListener("click", () => webXrAr.rotateBy(15));
  if (xrCloserBtn) xrCloserBtn.addEventListener("click", () => webXrAr.nudgeDistance(-0.2));
  if (xrFartherBtn) xrFartherBtn.addEventListener("click", () => webXrAr.nudgeDistance(0.2));
  if (xrNicheBtn) {
    xrNicheBtn.addEventListener("click", () => {
      const visible = webXrAr.toggleNiche();
      xrNicheBtn.textContent = visible ? "Ниша: ВКЛ" : "Ниша: ВЫКЛ";
    });
  }

  // Native AR 1:1: WebXR (Android Chrome) -> Scene Viewer fallback (Android GLB) / AR Quick Look (iPhone USDZ)
  function nativeArBasePath() {
    const model = state.model === "custom" ? "shk276" : state.model;
    return `/ar/m/${model}/${state.width}x${state.height}x${state.depth}`;
  }

  function nativeArUrl(ext) {
    return new URL(`${nativeArBasePath()}.${ext}`, window.location.origin).href;
  }

  function buildSceneViewerIntent() {
    const glb = encodeURIComponent(nativeArUrl("glb"));
    const title = encodeURIComponent(
      `${getActiveModelInfo().label} ${state.width}×${state.height}×${state.depth} см`
    );
    const fallback = encodeURIComponent(window.location.href);
    return `intent://arvr.google.com/scene-viewer/1.0?file=${glb}&mode=ar_preferred&resizable=false&title=${title}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${fallback};end;`;
  }

  function describeNativeAr() {
    const apple = detectAppleMobile();
    const android = /Android/i.test(navigator.userAgent || "");
    const dims = `${state.width} × ${state.height} × ${state.depth} см`;
    nativeArNote.classList.remove("is-warn");

    if (state.model === "custom" && apple) {
      nativeArNote.textContent =
        "Для загруженного .glb на iPhone используйте «Предпросмотр по камере с разметкой» (системный AR Quick Look на iPhone принимает только .usdz).";
      return;
    }

    if (webXrSupported) {
      nativeArNote.textContent = `Встроенный WebXR AR 1:1: наведите камеру на пол у стены и нажмите «Поставить сюда» — шкаф ${dims} и контур ниши закрепятся в комнате.`;
      return;
    }

    if (!nativeArAvailable && state.model !== "custom") {
      nativeArNote.classList.add("is-warn");
      nativeArNote.textContent =
        "AR 1:1 недоступен на этом адресе. Откройте приложение по основной ссылке https://shkaf-primerka.pages.dev";
      return;
    }

    if (apple) {
      nativeArNote.textContent = `Откроется AR Quick Look (iPhone): наведите камеру на пол у стены и нажмите на место — шкаф ${dims} встанет в реальном размере.`;
    } else if (android) {
      nativeArNote.textContent =
        state.model === "custom"
          ? "Для локального .glb без WebXR откроется предпросмотр через камеру с разметкой."
          : `Откроется Google AR (Android): наведите камеру на пол у стены и нажмите на место — шкаф ${dims} встанет в реальном размере. Если телефон предложит установить «Службы Google Play для AR» — согласитесь, это системный компонент.`;
    } else {
      nativeArNote.textContent =
        "AR 1:1 работает на смартфоне. Откройте эту страницу на телефоне (Chrome на Android или Safari на iPhone).";
    }
  }

  nativeArBtn.addEventListener("click", async () => {
    if (!validateAndApply({ strict: true })) return;
    const apple = detectAppleMobile();
    const android = /Android/i.test(navigator.userAgent || "");

    // Prefer in-browser WebXR AR on Android Chrome (works for both built-in & custom GLB with niche outline)
    if (webXrSupported) {
      try {
        await webXrAr.start(buildSceneSpecs());
        return;
      } catch {
        // If WebXR fails (e.g. ARCore declined/missing), open the live camera preview with clear explanation
        openArModal({
          fallbackReason:
            "На этом телефоне нет ARCore — открыт режим камеры. Наведите на стену и нажмите «Зафиксировать стену».",
        });
        return;
      }
    }

    if (state.model === "custom") {
      openArModal();
      return;
    }

    if (!nativeArAvailable) {
      openArModal();
      return;
    }
    if (apple) {
      iosArAnchor.setAttribute("href", `${nativeArUrl("usdz")}#allowsContentScaling=0`);
      iosArAnchor.click();
    } else if (android) {
      window.location.href = buildSceneViewerIntent();
    } else {
      openArModal();
    }
  });

  isWebXrArSupported().then((supported) => {
    webXrSupported = supported;
    describeNativeAr();
  });

  fetch(nativeArUrl("glb"), { method: "HEAD", cache: "no-store" })
    .then((res) => {
      nativeArAvailable = res.ok && /gltf-binary/i.test(res.headers.get("content-type") || "");
    })
    .catch(() => {
      nativeArAvailable = false;
    })
    .finally(describeNativeAr);
  describeNativeAr();

  // Android-safe wall photo fallback inside AR view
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
      throw new Error("Empty image");
    }

    const ratio = Math.min(1, MAX_SIDE / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * ratio));
    const dstH = Math.max(1, Math.round(srcH * ratio));
    const offscreen = document.createElement("canvas");
    offscreen.width = dstW;
    offscreen.height = dstH;
    offscreen.getContext("2d").drawImage(source, 0, 0, dstW, dstH);
    if (typeof source.close === "function") source.close();

    const blob = await new Promise((resolve) =>
      offscreen.toBlob((b) => resolve(b), "image/jpeg", 0.88)
    );
    return blob ? URL.createObjectURL(blob) : URL.createObjectURL(file);
  }

  async function loadFallbackWallPhoto(inputEl) {
    const file = inputEl?.files?.[0];
    if (!file) return;

    stopCameraStream();
    resetFreezeUi();
    showArToast("Загружаем фото стены...", 0);
    try {
      let nextUrl;
      try {
        nextUrl = await downscalePhotoToObjectUrl(file);
      } catch {
        nextUrl = URL.createObjectURL(file);
      }

      if (activeWallObjectUrl) {
        URL.revokeObjectURL(activeWallObjectUrl);
      }
      activeWallObjectUrl = nextUrl;

      await new Promise((resolve, reject) => {
        const onLoad = () => {
          arWallPhotoEl.removeEventListener("load", onLoad);
          arWallPhotoEl.removeEventListener("error", onErr);
          resolve();
        };
        const onErr = () => {
          arWallPhotoEl.removeEventListener("load", onLoad);
          arWallPhotoEl.removeEventListener("error", onErr);
          reject(new Error("wall photo load error"));
        };
        arWallPhotoEl.addEventListener("load", onLoad);
        arWallPhotoEl.addEventListener("error", onErr);
        arWallPhotoEl.src = nextUrl;
      });

      arWallPhotoEl.hidden = false;
      showArToast("Фото стены загружено — совместите 3D-шкаф и разметку со стеной.", 4000);
    } catch {
      showArToast("Не удалось открыть фото. Попробуйте другой файл JPG/PNG.", 4500);
    } finally {
      if (inputEl) {
        inputEl.value = "";
      }
    }
  }

  photoInput.addEventListener("change", () => loadFallbackWallPhoto(photoInput));
  galleryInput.addEventListener("change", () => loadFallbackWallPhoto(galleryInput));

  // Snapshot export (live camera video + 3D WebGL wardrobe)
  savePhotoBtn.addEventListener("click", () => {
    const badge = `${getActiveModelInfo().label} · ${state.width} × ${state.height} × ${state.depth} см`;
    const snapCanvas = ar3D.captureSnapshot(cameraVideoEl, arWallPhotoEl, badge);
    snapCanvas.toBlob(async (blob) => {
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
      showArToast("Снимок сохранён.", 3000);
    }, "image/png");
  });

  const gateCtrl = initAccessGate(() => {
    validateAndApply({ strict: false });
    room3D.render();
  });

  if (logoutBtn && gateCtrl) {
    logoutBtn.addEventListener("click", () => {
      if (state.ar.open) closeArModal();
      gateCtrl.lock();
    });
  }

  validateAndApply({ strict: false });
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
    // Ignore storage restrictions
  }
}

function clearStoredAccess() {
  try {
    window.localStorage.removeItem(ACCESS_STORAGE_KEY);
  } catch {
    // Ignore storage restrictions
  }
}

function initAccessGate(onUnlocked) {
  const accessGate = document.getElementById("access-gate");
  const accessForm = document.getElementById("access-form");
  const accessInput = document.getElementById("access-code-input");
  const accessError = document.getElementById("access-error");
  if (!accessGate || !accessForm || !accessInput || !accessError) return null;

  function unlock() {
    accessError.hidden = true;
    accessGate.hidden = true;
    document.body.classList.remove("is-locked");
    requestAnimationFrame(() => onUnlocked());
  }

  function lock() {
    clearStoredAccess();
    accessError.hidden = true;
    accessInput.value = "";
    accessGate.hidden = false;
    document.body.classList.add("is-locked");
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
    } catch {}
    unlock();
  } else if (readStoredAccess() === ACCESS_CODE) {
    unlock();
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

  return { unlock, lock };
}

initApp();
