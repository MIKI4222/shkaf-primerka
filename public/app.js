const WARDROBE = {
  name: "Шкаф «Орех»",
  width: 180,
  height: 240,
  depth: 60,
};

const STORAGE_KEY = "shkaf-primerka-v1";

function detectPlatform() {
  const ua = navigator.userAgent || "";
  const android = /Android/i.test(ua);
  const appleMobile =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const inAppWebView = /Telegram|WhatsApp|FBAN|FBAV|Instagram|wv\)/i.test(ua);
  return { android, appleMobile, inAppWebView };
}

function buildAndroidIntentUrl() {
  const absoluteGlb = new URL("./models/wardrobe.glb", window.location.href).href;
  const fallback = encodeURIComponent(window.location.href);
  const encodedGlb = encodeURIComponent(absoluteGlb);
  return `intent://arvr.google.com/scene-viewer/1.0?file=${encodedGlb}&mode=ar_preferred&resizable=false&title=${encodeURIComponent(
    WARDROBE.name
  )}#Intent;scheme=https;package=com.google.android.googlequicksearchbox;action=android.intent.action.VIEW;S.browser_fallback_url=${fallback};end;`;
}

async function initArExperience() {
  const viewer = document.getElementById("wardrobe-viewer");
  const androidLink = document.getElementById("android-ar-link");
  const iosLink = document.getElementById("ios-ar-link");
  const statusEl = document.getElementById("ar-status");
  const httpsWarning = document.getElementById("https-warning");
  const webviewWarning = document.getElementById("webview-warning");

  const { android, appleMobile, inAppWebView } = detectPlatform();
  const isLocalhost = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  const hasHttps = window.location.protocol === "https:" || isLocalhost;

  if (!hasHttps) {
    httpsWarning.hidden = false;
  }

  if (inAppWebView && webviewWarning) {
    webviewWarning.hidden = false;
  }

  if (android) {
    androidLink.href = buildAndroidIntentUrl();
    androidLink.hidden = false;
    statusEl.textContent =
      "Android: нажмите кнопку AR и наведите камеру на пол у нужной стены. Масштаб зафиксирован 1:1 (180 × 240 × 60 см).";
  } else if (appleMobile) {
    iosLink.hidden = false;
    statusEl.textContent =
      "iPhone / iPad: откройте страницу в Safari, нажмите кнопку AR и наведите камеру на пол у стены. Масштаб зафиксирован 1:1.";
  } else {
    const webXr = (await navigator.xr?.isSessionSupported?.("immersive-ar").catch(() => false)) || false;
    if (webXr) {
      statusEl.textContent =
        "Доступен WebXR AR: нажмите «Примерить через камеру (AR)» в правом нижнем углу 3D-окна.";
    } else {
      statusEl.textContent =
        "Вы открыли страницу на компьютере: здесь можно покрутить 3D-модель или включить веб-камеру, а для точного AR 1:1 откройте HTTPS-ссылку на Android или iPhone.";
    }
  }

  viewer?.addEventListener("ar-status", (event) => {
    if (event.detail?.status === "failed") {
      statusEl.textContent =
        "Не удалось запустить AR автоматически. Проверьте разрешение для камеры и воспользуйтесь кнопкой «Камера в браузере» или прямым запуском выше.";
    }
  });
}

function initLiveCamera() {
  const viewerWrap = document.getElementById("viewer-wrap");
  const videoEl = document.getElementById("camera-feed");
  const viewer = document.getElementById("wardrobe-viewer");
  const liveBtn = document.getElementById("live-camera-btn");
  const stopBtn = document.getElementById("stop-camera-btn");
  const controlsEl = document.getElementById("live-camera-controls");
  const distanceInput = document.getElementById("camera-distance");
  const distanceLabel = document.getElementById("distance-label");
  const heightInput = document.getElementById("camera-height");
  const heightLabel = document.getElementById("height-label");
  const statusEl = document.getElementById("ar-status");
  const cameraErrorEl = document.getElementById("camera-error");

  let activeStream = null;

  function showCameraError(message) {
    if (cameraErrorEl) {
      cameraErrorEl.textContent = message;
      cameraErrorEl.hidden = !message;
    }
    if (message) {
      statusEl.textContent = message;
    }
  }

  function applyLivePlacement() {
    const dist = Number(distanceInput.value).toFixed(1);
    const height = Number(heightInput.value).toFixed(2);
    distanceLabel.textContent = `${dist} м`;
    heightLabel.textContent = `${height} м`;

    let orbitStr = `22deg 82deg ${dist}m`;
    try {
      const orbit = viewer?.getCameraOrbit?.();
      if (orbit && Number.isFinite(orbit.theta) && Number.isFinite(orbit.phi)) {
        const thetaDeg = ((orbit.theta * 180) / Math.PI).toFixed(1);
        const phiDeg = ((orbit.phi * 180) / Math.PI).toFixed(1);
        orbitStr = `${thetaDeg}deg ${phiDeg}deg ${dist}m`;
      }
    } catch {
      // fallback to default orbit string
    }

    if (viewer) {
      viewer.cameraOrbit = orbitStr;
      viewer.cameraTarget = `0m ${height}m 0m`;
    }
  }

  function stopCamera() {
    if (activeStream) {
      for (const track of activeStream.getTracks()) {
        track.stop();
      }
      activeStream = null;
    }
    videoEl.pause();
    videoEl.srcObject = null;
    videoEl.hidden = true;
    viewerWrap.classList.remove("camera-active");
    controlsEl.hidden = true;
    liveBtn.textContent = "Камера в браузере (без установки)";
    if (viewer) {
      viewer.cameraOrbit = "22deg 78deg 4.2m";
      viewer.cameraTarget = "auto auto auto";
    }
  }

  async function requestCameraStream() {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
    } catch (err) {
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        throw err;
      }
      return navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
    }
  }

  async function startCamera() {
    showCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      showCameraError(
        "Камера в браузере недоступна: откройте ссылку напрямую в Chrome или Safari (не внутри Telegram/WhatsApp) по адресу https://..."
      );
      return;
    }

    liveBtn.disabled = true;
    try {
      const stream = await requestCameraStream();
      activeStream = stream;
      videoEl.muted = true;
      videoEl.playsInline = true;
      videoEl.setAttribute("playsinline", "");
      videoEl.srcObject = stream;
      videoEl.hidden = false;
      await videoEl.play().catch((e) => {
        if (e?.name !== "AbortError") {
          throw e;
        }
      });

      viewerWrap.classList.add("camera-active");
      controlsEl.hidden = false;
      liveBtn.textContent = "Выключить камеру";
      applyLivePlacement();
      statusEl.textContent =
        "Камера включена: наведите на стену, вращайте шкаф пальцем и подстройте масштаб ползунками.";
    } catch (err) {
      stopCamera();
      const name = err?.name || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        showCameraError(
          "Доступ к камере запрещён. Нажмите на значок замка/настроек в адресной строке Chrome, разрешите камеру и обновите страницу."
        );
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        showCameraError("На этом устройстве не найдена камера.");
      } else {
        showCameraError(
          `Не удалось включить камеру (${name || "ошибка"}). Откройте ссылку напрямую в Chrome и убедитесь, что камера не занята другим приложением.`
        );
      }
    } finally {
      liveBtn.disabled = false;
    }
  }

  liveBtn.addEventListener("click", () => {
    if (activeStream) {
      stopCamera();
      showCameraError("");
      statusEl.textContent = "Камера выключена.";
    } else {
      startCamera();
    }
  });

  stopBtn.addEventListener("click", () => {
    stopCamera();
    showCameraError("");
    statusEl.textContent = "Камера выключена.";
  });

  distanceInput.addEventListener("input", applyLivePlacement);
  heightInput.addEventListener("input", applyLivePlacement);

  window.addEventListener("pagehide", stopCamera);
  window.addEventListener("beforeunload", stopCamera);
}

function formatAxisDelta(label, spaceValue, wardrobeValue) {
  const diff = spaceValue - wardrobeValue;
  if (diff >= 0) {
    return `${label} — запас ${diff} см`;
  }
  return `${label} — не хватает ${Math.abs(diff)} см`;
}

function projectPoint(point, yawDeg, center, scale, camDist) {
  const yaw = (yawDeg * Math.PI) / 180;
  const pitch = (18 * Math.PI) / 180;

  // Center coordinates relative to target center
  const x = point[0] - center[0];
  const y = point[1] - center[1];
  const z = point[2] - center[2];

  // Rotate around Y axis (yaw)
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const rx = x * cosY + z * sinY;
  const rz = -x * sinY + z * cosY;

  // Rotate around X axis (pitch)
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const py = y * cosP - rz * sinP;
  const pz = y * sinP + rz * cosP;

  const perspective = camDist / Math.max(80, camDist - pz);
  return {
    x: scale.cx + rx * scale.factor * perspective,
    y: scale.cy - py * scale.factor * perspective,
  };
}

function drawBoxWireframe(ctx, bounds, yawDeg, center, scale, camDist, style) {
  const [x0, y0, z0, x1, y1, z1] = bounds;
  const pts = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ].map((p) => projectPoint(p, yawDeg, center, scale, camDist));

  const edges = [
    [0, 1], [1, 2], [2, 3], [3, 0],
    [4, 5], [5, 6], [6, 7], [7, 4],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];

  ctx.save();
  ctx.strokeStyle = style.stroke;
  ctx.lineWidth = style.lineWidth || 1.5;
  if (style.dashed) {
    ctx.setLineDash([6, 5]);
  }
  ctx.beginPath();
  for (const [a, b] of edges) {
    ctx.moveTo(pts[a].x, pts[a].y);
    ctx.lineTo(pts[b].x, pts[b].y);
  }
  ctx.stroke();

  if (style.fill) {
    ctx.fillStyle = style.fill;
    // Front (+Z) face
    ctx.beginPath();
    ctx.moveTo(pts[4].x, pts[4].y);
    ctx.lineTo(pts[5].x, pts[5].y);
    ctx.lineTo(pts[6].x, pts[6].y);
    ctx.lineTo(pts[7].x, pts[7].y);
    ctx.closePath();
    ctx.fill();

    // Top (+Y) face
    ctx.beginPath();
    ctx.moveTo(pts[3].x, pts[3].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.lineTo(pts[6].x, pts[6].y);
    ctx.lineTo(pts[7].x, pts[7].y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawScene(canvas, state) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const { roomWidth, roomHeight, roomDepth, nicheWidth, nicheHeight, nicheDepth, viewMode, angle } = state;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Back wall is at Z = 0, room extends forward to Z = roomDepth
  const roomBounds = [-roomWidth / 2, 0, 0, roomWidth / 2, roomHeight, roomDepth];
  const nicheBounds = [-nicheWidth / 2, 0, 0, nicheWidth / 2, nicheHeight, nicheDepth];
  const wardrobeBounds = [-WARDROBE.width / 2, 0, 0, WARDROBE.width / 2, WARDROBE.height, WARDROBE.depth];

  const focusRoom = viewMode === "room";
  const targetWidth = focusRoom ? roomWidth : Math.max(nicheWidth, WARDROBE.width) * 1.2;
  const targetHeight = focusRoom ? roomHeight : Math.max(nicheHeight, WARDROBE.height) * 1.15;
  const targetDepth = focusRoom ? roomDepth : Math.max(nicheDepth, WARDROBE.depth) * 1.2;

  const center = [0, targetHeight * 0.48, targetDepth * 0.4];
  const maxDim = Math.max(targetWidth, targetHeight * 1.3, targetDepth * 0.9);
  const scale = {
    cx: w / 2,
    cy: h * 0.56,
    factor: Math.min(w, h) / (maxDim * 1.18),
  };
  const camDist = maxDim * 2.4;

  if (focusRoom) {
    drawBoxWireframe(ctx, roomBounds, angle, center, scale, camDist, {
      stroke: "#b8aea2",
      lineWidth: 1.5,
    });
  }

  drawBoxWireframe(ctx, nicheBounds, angle, center, scale, camDist, {
    stroke: "#2d6cdf",
    lineWidth: 2,
    dashed: true,
  });

  const fits =
    nicheWidth >= WARDROBE.width && nicheHeight >= WARDROBE.height && nicheDepth >= WARDROBE.depth;

  drawBoxWireframe(ctx, wardrobeBounds, angle, center, scale, camDist, {
    stroke: fits ? "#5b371b" : "#b42318",
    lineWidth: 2.2,
    fill: fits ? "rgba(107, 68, 35, 0.28)" : "rgba(180, 35, 24, 0.22)",
  });

  // Legend
  ctx.save();
  ctx.font = "13px sans-serif";
  ctx.fillStyle = "#4b443e";
  ctx.fillText("Коричневый — шкаф «Орех» (180×240×60 см)", 14, 24);
  ctx.fillStyle = "#2d6cdf";
  ctx.fillText("Синий пунктир — выбранное место под шкаф", 14, 44);
  ctx.restore();
}

function initCalculator() {
  const form = document.getElementById("fit-form");
  const fillBtn = document.getElementById("fill-example");
  const errorEl = document.getElementById("form-error");
  const resultEl = document.getElementById("fit-result");
  const verdictEl = document.getElementById("fit-verdict");
  const listEl = document.getElementById("fit-clearances");
  const viewSelect = document.getElementById("view-mode");
  const angleInput = document.getElementById("view-angle");
  const angleLabel = document.getElementById("angle-label");
  const canvas = document.getElementById("fit-canvas");

  const inputs = {
    roomWidth: document.getElementById("room-width"),
    roomHeight: document.getElementById("room-height"),
    roomDepth: document.getElementById("room-depth"),
    nicheWidth: document.getElementById("niche-width"),
    nicheHeight: document.getElementById("niche-height"),
    nicheDepth: document.getElementById("niche-depth"),
  };

  let currentState = null;

  function renderCalculation(values) {
    const fits =
      values.nicheWidth >= WARDROBE.width &&
      values.nicheHeight >= WARDROBE.height &&
      values.nicheDepth >= WARDROBE.depth;

    verdictEl.className = `verdict ${fits ? "fits" : "no-fit"}`;
    verdictEl.textContent = fits
      ? "По размерам шкаф помещается."
      : "По размерам шкаф не помещается — проверьте отмеченные оси.";

    listEl.innerHTML = "";
    const items = [
      formatAxisDelta("По ширине", values.nicheWidth, WARDROBE.width),
      formatAxisDelta("По высоте", values.nicheHeight, WARDROBE.height),
      formatAxisDelta("По глубине", values.nicheDepth, WARDROBE.depth),
    ];
    for (const text of items) {
      const li = document.createElement("li");
      li.textContent = text;
      listEl.appendChild(li);
    }

    currentState = {
      ...values,
      viewMode: viewSelect.value,
      angle: Number(angleInput.value),
    };
    angleLabel.textContent = `${currentState.angle}°`;
    resultEl.hidden = false;
    drawScene(canvas, currentState);

    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(currentState));
    } catch {
      // ignore storage errors
    }
  }

  fillBtn.addEventListener("click", () => {
    inputs.roomWidth.value = "360";
    inputs.roomHeight.value = "260";
    inputs.roomDepth.value = "420";
    inputs.nicheWidth.value = "185";
    inputs.nicheHeight.value = "245";
    inputs.nicheDepth.value = "65";
    errorEl.hidden = true;
  });

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    errorEl.hidden = true;

    const labels = {
      roomWidth: "Ширина стены",
      roomHeight: "Высота потолка",
      roomDepth: "Длина комнаты",
      nicheWidth: "Ширина места под шкаф",
      nicheHeight: "Высота места под шкаф",
      nicheDepth: "Глубина места под шкаф",
    };

    const values = {};
    for (const [key, input] of Object.entries(inputs)) {
      const n = Number(input.value);
      if (!input.value || !Number.isFinite(n) || n <= 0) {
        errorEl.textContent = `Заполните поле «${labels[key]}» в сантиметрах.`;
        errorEl.hidden = false;
        input.focus();
        return;
      }
      values[key] = Math.round(n);
    }

    renderCalculation(values);
  });

  viewSelect.addEventListener("change", () => {
    if (currentState) {
      currentState.viewMode = viewSelect.value;
      drawScene(canvas, currentState);
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(currentState));
      } catch {}
    }
  });

  angleInput.addEventListener("input", () => {
    angleLabel.textContent = `${angleInput.value}°`;
    if (currentState) {
      currentState.angle = Number(angleInput.value);
      drawScene(canvas, currentState);
    }
  });

  // Restore saved state after returning from native mobile AR viewer
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      for (const [key, input] of Object.entries(inputs)) {
        if (parsed[key]) input.value = String(parsed[key]);
      }
      if (parsed.viewMode) viewSelect.value = parsed.viewMode;
      if (parsed.angle !== undefined) angleInput.value = String(parsed.angle);
      if (parsed.roomWidth && parsed.nicheWidth) {
        renderCalculation(parsed);
      }
    }
  } catch {
    // ignore storage restore failure
  }
}

initArExperience();
initLiveCamera();
initCalculator();
