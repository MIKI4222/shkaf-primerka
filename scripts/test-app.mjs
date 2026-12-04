import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const pub = path.join(root, "public");

function assertFile(relPath, minBytes = 1) {
  const full = path.join(pub, relPath);
  assert.ok(fs.existsSync(full), `Missing file: public/${relPath}`);
  const size = fs.statSync(full).size;
  assert.ok(size >= minBytes, `File too small (${size} bytes): public/${relPath}`);
}

function main() {
  // 1. Verify core files, presentation video, Three.js bundle, assets & 3D models
  assertFile(".nojekyll", 0);
  assertFile("index.html", 2000);
  assertFile("styles.css", 2000);
  assertFile("app.js", 2000);
  assertFile("wardrobe3d.js", 2000);
  assertFile("vendor/three.module.min.js", 500000);
  assertFile("presentation/index.html", 1000);
  assertFile("presentation.mp4", 7000000);

  for (const img of [
    "assets/wardrobe-walnut.png",
    "assets/wardrobe-loft.png",
    "assets/wardrobe-cream.png",
    "assets/wardrobe-oak.png",
    "assets/wardrobe-graphite.png",
  ]) {
    assertFile(img, 10000);
  }

  for (const glb of [
    "models/wardrobe.glb",
    "models/wardrobe-loft.glb",
    "models/wardrobe-cream.glb",
    "models/wardrobe-walnut.glb",
    "models/wardrobe-oak.glb",
    "models/wardrobe-graphite.glb",
  ]) {
    assertFile(glb, 10000);
  }
  assertFile("models/wardrobe.usdz", 1000);

  // Ensure fake stock bedroom image is gone
  assert.ok(!fs.existsSync(path.join(pub, "assets/demo-room.png")), "demo-room.png must be removed");

  // 2. Verify HTML structure: access gate, 6 room+niche fields, 3D room canvas, and full-screen AR modal
  const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
  for (const id of [
    "access-gate",
    "access-form",
    "access-code-input",
    "room-width",
    "room-height",
    "room-length",
    "niche-width",
    "niche-height",
    "niche-depth",
    "show-fit-btn",
    "open-camera-btn",
    "room-3d-canvas",
    "ar-modal",
    "ar-3d-canvas",
    "camera-video",
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing #${id} in index.html`);
  }

  // Android-safe file inputs
  assert.match(html, /<label[^>]+for="photo-input"/);
  assert.match(html, /<label[^>]+for="gallery-input"/);
  const photoInputTag = html.match(/<input[^>]*id="photo-input"[^>]*>/);
  const galleryInputTag = html.match(/<input[^>]*id="gallery-input"[^>]*>/);
  assert.ok(photoInputTag && !/\bhidden\b/.test(photoInputTag[0]), "#photo-input must not use hidden");
  assert.ok(galleryInputTag && !/\bhidden\b/.test(galleryInputTag[0]), "#gallery-input must not use hidden");

  const videoBlock = html.match(/<video[\s\S]*?id="camera-video"[\s\S]*?>/);
  assert.ok(videoBlock, "Missing #camera-video");
  assert.ok(/\bautoplay\b/.test(videoBlock[0]), "#camera-video must have autoplay");
  assert.ok(/\bplaysinline\b/.test(videoBlock[0]), "#camera-video must have playsinline");
  assert.ok(/\bmuted\b/.test(videoBlock[0]), "#camera-video must have muted");

  // 3. Verify CSS rules
  const css = fs.readFileSync(path.join(pub, "styles.css"), "utf8");
  const srRule = css.match(/\.sr-only-file\s*\{[^}]*\}/);
  assert.ok(srRule && !/display\s*:\s*none/i.test(srRule[0]), ".sr-only-file must not use display: none");

  // 4. Verify JS syntax & key capabilities
  const appPath = path.join(pub, "app.js");
  const w3dPath = path.join(pub, "wardrobe3d.js");
  execFileSync(process.execPath, ["--check", appPath], { stdio: "inherit" });
  execFileSync(process.execPath, ["--check", w3dPath], { stdio: "inherit" });

  const js = fs.readFileSync(appPath, "utf8");
  assert.ok(js.includes("getUserMedia"), "app.js must use getUserMedia");
  assert.ok(js.includes("facingMode"), "app.js must request environment camera");
  assert.ok(js.includes("ACCESS_CODE"), "app.js must enforce ACCESS_CODE");
  assert.ok(js.includes("shkaf_access_v1"), "app.js must persist access");
  assert.ok(js.includes("createObjectURL"), "app.js must use URL.createObjectURL");
  assert.ok(js.includes("createImageBitmap"), "app.js must use createImageBitmap");
  assert.ok(js.includes('inputEl.value = ""'), "app.js must reset file input");

  console.log("ALL 3D ROOM, PRESENTATION & LIVE AR ASSERTIONS PASSED");
}

main();
