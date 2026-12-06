import * as THREE from "./vendor/three.module.min.js";
import { buildWardrobeMeshGroup } from "./wardrobe3d.js";

export async function isWebXrArSupported() {
  if (!navigator.xr || typeof navigator.xr.isSessionSupported !== "function") {
    return false;
  }
  try {
    return await navigator.xr.isSessionSupported("immersive-ar");
  } catch {
    return false;
  }
}

export function createWebXrArController({ overlayEl, statusEl, onPlacedChange, onSessionEnd } = {}) {
  let session = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let reticle = null;
  let placedRoot = null;
  let wardrobeHolder = null;
  let nicheWire = null;
  let hitTestSource = null;
  let localSpace = null;
  let isPlaced = false;
  let showNiche = true;
  let yawDeg = 0;
  let activeSpecs = null;
  let lastReticleMatrix = null;

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function disposeGroup(group) {
    if (!group) return;
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child.userData && typeof child.userData.disposeGroup === "function") {
        child.userData.disposeGroup();
      } else {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      }
    }
  }

  function rebuildPlacedContent() {
    if (!placedRoot || !wardrobeHolder || !activeSpecs) return;
    disposeGroup(wardrobeHolder);
    if (nicheWire) {
      placedRoot.remove(nicheWire);
      nicheWire.geometry.dispose();
      nicheWire.material.dispose();
      nicheWire = null;
    }

    const wM = activeSpecs.wardrobeW / 100;
    const hM = activeSpecs.wardrobeH / 100;
    const dM = activeSpecs.wardrobeD / 100;

    const group = buildWardrobeMeshGroup({
      modelKey: activeSpecs.modelKey,
      srcUrl: activeSpecs.modelSrc,
      widthM: wM,
      heightM: hM,
      depthM: dM,
      customTemplate: activeSpecs.customTemplate || null,
    });
    // Shift so cabinet is centered on X and Z around the floor reticle point
    group.position.set(0, 0, -dM / 2);
    wardrobeHolder.add(group);

    const nW = Math.max(0.6, (activeSpecs.nicheW || 200) / 100);
    const nH = Math.max(1.0, (activeSpecs.nicheH || 250) / 100);
    const nD = Math.max(0.3, (activeSpecs.nicheD || 70) / 100);
    const boxGeo = new THREE.BoxGeometry(nW, nH, nD);
    const edges = new THREE.EdgesGeometry(boxGeo);
    boxGeo.dispose();
    const mat = new THREE.LineDashedMaterial({
      color: activeSpecs.fits ? 0x4ade80 : 0xf87171,
      dashSize: 0.08,
      gapSize: 0.05,
    });
    nicheWire = new THREE.LineSegments(edges, mat);
    nicheWire.position.set(0, nH / 2, (nD - dM) / 2);
    nicheWire.computeLineDistances();
    nicheWire.visible = showNiche;
    placedRoot.add(nicheWire);
  }

  function placeAtReticle() {
    if (!reticle || !reticle.visible || !placedRoot) return false;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    reticle.matrix.decompose(pos, quat, scale);

    placedRoot.position.copy(pos);
    // Face the camera horizontally on initial placement
    if (camera) {
      const camPos = new THREE.Vector3();
      camera.getWorldPosition(camPos);
      const dx = camPos.x - pos.x;
      const dz = camPos.z - pos.z;
      const baseYaw = Math.atan2(dx, dz);
      yawDeg = Math.round(THREE.MathUtils.radToDeg(baseYaw));
    } else {
      yawDeg = 0;
    }
    placedRoot.rotation.set(0, THREE.MathUtils.degToRad(yawDeg), 0);
    placedRoot.visible = true;
    reticle.visible = false;
    isPlaced = true;
    setStatus("Шкаф установлен 1:1 — можно ходить вокруг");
    if (typeof onPlacedChange === "function") onPlacedChange(true);
    return true;
  }

  function resetPlacement() {
    isPlaced = false;
    if (placedRoot) placedRoot.visible = false;
    setStatus("Наведите камеру на пол у стены и нажмите «Поставить сюда»");
    if (typeof onPlacedChange === "function") onPlacedChange(false);
  }

  function rotateBy(deltaDeg) {
    if (!placedRoot || !isPlaced) return;
    yawDeg += deltaDeg;
    placedRoot.rotation.set(0, THREE.MathUtils.degToRad(yawDeg), 0);
  }

  function nudgeDistance(deltaMeters) {
    if (!placedRoot || !isPlaced) return;
    // Move horizontally away from (+delta) or closer to (-delta) the viewer, keeping Y pinned to the floor
    const dir = new THREE.Vector3();
    if (camera) {
      const camPos = new THREE.Vector3();
      camera.getWorldPosition(camPos);
      dir.subVectors(placedRoot.position, camPos);
      dir.y = 0;
    }
    if (dir.lengthSq() < 0.0001) {
      const yawRad = THREE.MathUtils.degToRad(yawDeg);
      dir.set(-Math.sin(yawRad), 0, -Math.cos(yawRad));
    } else {
      dir.normalize();
    }
    placedRoot.position.addScaledVector(dir, deltaMeters);
  }

  function toggleNiche() {
    showNiche = !showNiche;
    if (nicheWire) nicheWire.visible = showNiche;
    return showNiche;
  }

  async function stop() {
    if (session) {
      const s = session;
      session = null;
      try {
        await s.end();
      } catch {
        // Ignore already-ended session
      }
    }
  }

  function cleanup() {
    if (hitTestSource) {
      try {
        hitTestSource.cancel();
      } catch {}
      hitTestSource = null;
    }
    if (renderer) {
      renderer.setAnimationLoop(null);
      disposeGroup(wardrobeHolder);
      if (renderer.domElement && renderer.domElement.parentNode) {
        renderer.domElement.parentNode.removeChild(renderer.domElement);
      }
      renderer.dispose();
      renderer = null;
    }
    scene = null;
    camera = null;
    reticle = null;
    placedRoot = null;
    wardrobeHolder = null;
    nicheWire = null;
    localSpace = null;
    isPlaced = false;
    lastReticleMatrix = null;
    if (overlayEl) overlayEl.hidden = true;
    if (typeof onSessionEnd === "function") onSessionEnd();
  }

  async function start(specs) {
    if (session) return true;
    activeSpecs = { ...specs };

    const sessionInit = {
      requiredFeatures: ["hit-test"],
      optionalFeatures: ["local-floor", "dom-overlay"],
    };
    if (overlayEl) {
      overlayEl.hidden = false;
      sessionInit.domOverlay = { root: overlayEl };
    }

    try {
      session = await navigator.xr.requestSession("immersive-ar", sessionInit);
    } catch (err) {
      if (overlayEl) overlayEl.hidden = true;
      throw err;
    }

    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local");
    document.body.appendChild(renderer.domElement);
    renderer.domElement.className = "xr-webgl-canvas";

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera();

    const hemi = new THREE.HemisphereLight(0xffffff, 0xcabfb0, 1.45);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xfff5e8, 1.15);
    dir.position.set(1.5, 4.0, 2.5);
    scene.add(dir);

    // Floor placement reticle
    const ringGeo = new THREE.RingGeometry(0.11, 0.16, 32).rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffe4a3, side: THREE.DoubleSide });
    reticle = new THREE.Mesh(ringGeo, ringMat);
    reticle.matrixAutoUpdate = false;
    reticle.visible = false;
    scene.add(reticle);

    placedRoot = new THREE.Group();
    placedRoot.visible = false;
    wardrobeHolder = new THREE.Group();
    placedRoot.add(wardrobeHolder);
    scene.add(placedRoot);
    rebuildPlacedContent();

    isPlaced = false;
    setStatus("Медленно поводите телефоном по полу у стены...");
    if (typeof onPlacedChange === "function") onPlacedChange(false);

    session.addEventListener("end", cleanup);
    session.addEventListener("select", () => {
      if (!isPlaced && reticle && reticle.visible) {
        placeAtReticle();
      }
    });

    const gl = renderer.getContext();
    if (gl && typeof gl.makeXRCompatible === "function") {
      await gl.makeXRCompatible();
    }
    await renderer.xr.setSession(session);

    const viewerSpace = await session.requestReferenceSpace("viewer");
    localSpace = await session.requestReferenceSpace("local");
    hitTestSource = await session.requestHitTestSource({ space: viewerSpace });

    renderer.setAnimationLoop((_ts, frame) => {
      if (!frame || !renderer) return;
      if (!isPlaced && hitTestSource && localSpace) {
        const hits = frame.getHitTestResults(hitTestSource);
        if (hits.length > 0) {
          const pose = hits[0].getPose(localSpace);
          if (pose) {
            reticle.visible = true;
            reticle.matrix.fromArray(pose.transform.matrix);
            lastReticleMatrix = pose.transform.matrix;
            setStatus("Пол найден — нажмите «Поставить сюда» или коснитесь экрана");
          }
        } else {
          reticle.visible = false;
          if (!lastReticleMatrix) {
            setStatus("Медленно поводите телефоном по полу у стены...");
          }
        }
      }
      renderer.render(scene, camera);
    });

    return true;
  }

  return {
    start,
    stop,
    placeAtReticle,
    resetPlacement,
    rotateBy,
    nudgeDistance,
    toggleNiche,
    updateSpecs(nextSpecs) {
      activeSpecs = { ...activeSpecs, ...nextSpecs };
      rebuildPlacedContent();
    },
  };
}
