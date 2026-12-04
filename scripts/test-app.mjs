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
  // 1. Verify all required files exist
  assertFile(".nojekyll", 0);
  assertFile("index.html", 1000);
  assertFile("styles.css", 1000);
  assertFile("app.js", 1000);

  for (const img of [
    "assets/demo-room.png",
    "assets/wardrobe-loft.png",
    "assets/wardrobe-cream.png",
    "assets/wardrobe-walnut.png",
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

  // 2. Verify HTML uses Android-safe <label for="..."> triggers and sr-only-file inputs without hidden attr
  const html = fs.readFileSync(path.join(pub, "index.html"), "utf8");
  assert.match(html, /<label[^>]+for="photo-input"/);
  assert.match(html, /<label[^>]+for="gallery-input"/);

  const photoInputTag = html.match(/<input[^>]*id="photo-input"[^>]*>/);
  const galleryInputTag = html.match(/<input[^>]*id="gallery-input"[^>]*>/);
  assert.ok(photoInputTag, "Missing #photo-input");
  assert.ok(galleryInputTag, "Missing #gallery-input");
  assert.ok(!/\bhidden\b/.test(photoInputTag[0]), "#photo-input must not use hidden attribute");
  assert.ok(!/\bhidden\b/.test(galleryInputTag[0]), "#gallery-input must not use hidden attribute");
  assert.match(photoInputTag[0], /sr-only-file/);
  assert.match(galleryInputTag[0], /sr-only-file/);

  // 3. Verify room dimension inputs and live camera video elements
  assert.ok(html.includes('id="room-width"'), "Missing #room-width");
  assert.ok(html.includes('id="room-height"'), "Missing #room-height");
  assert.ok(html.includes('id="room-depth"'), "Missing #room-depth");
  assert.ok(html.includes('id="camera-toggle-btn"'), "Missing #camera-toggle-btn");

  const videoBlock = html.match(/<video[\s\S]*?id="camera-video"[\s\S]*?>/);
  assert.ok(videoBlock, "Missing #camera-video");
  assert.ok(/\bautoplay\b/.test(videoBlock[0]), "#camera-video must have autoplay");
  assert.ok(/\bplaysinline\b/.test(videoBlock[0]), "#camera-video must have playsinline");
  assert.ok(/\bmuted\b/.test(videoBlock[0]), "#camera-video must have muted");

  // 4. Verify CSS uses accessible hidden class, not display:none on inputs
  const css = fs.readFileSync(path.join(pub, "styles.css"), "utf8");
  const srRule = css.match(/\.sr-only-file\s*\{[^}]*\}/);
  assert.ok(srRule, "Missing .sr-only-file rule in styles.css");
  assert.ok(!/display\s*:\s*none/i.test(srRule[0]), ".sr-only-file must not use display: none");

  // 5. Verify access-code gate markup
  assert.ok(html.includes('id="access-gate"'), "Missing #access-gate in index.html");
  assert.ok(html.includes('id="access-form"'), "Missing #access-form in index.html");
  assert.ok(html.includes('id="access-code-input"'), "Missing #access-code-input in index.html");

  // 6. Verify JS syntax, live camera API, access gate & Android-safe photo decode helpers
  const appPath = path.join(pub, "app.js");
  execFileSync(process.execPath, ["--check", appPath], { stdio: "inherit" });
  const js = fs.readFileSync(appPath, "utf8");
  assert.ok(js.includes("getUserMedia"), "app.js must invoke getUserMedia for live camera");
  assert.ok(js.includes("facingMode"), "app.js must request rear environment camera via facingMode");
  assert.ok(js.includes("ACCESS_CODE"), "app.js must define ACCESS_CODE");
  assert.ok(js.includes("shkaf_access_v1"), "app.js must persist unlock in shkaf_access_v1");
  assert.ok(js.includes("createObjectURL"), "app.js must use URL.createObjectURL");
  assert.ok(js.includes("createImageBitmap"), "app.js must use createImageBitmap for EXIF & large photos");
  assert.ok(js.includes('inputEl.value = ""'), "app.js must reset file input value in finally");

  console.log("ALL STATIC & ANDROID-UPLOAD ASSERTIONS PASSED");
}

main();
