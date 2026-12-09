// Validates the on-demand AR model generator (public/_worker.js) without a Cloudflare runtime.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import worker, {
  buildGlb,
  buildUsda,
  buildUsdzModel,
  crc32,
  parseArPath,
} from "../public/_worker.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pub = path.resolve(__dirname, "..", "public");

function readGlb(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(dv.getUint32(0, true), 0x46546c67, "GLB magic");
  assert.equal(dv.getUint32(4, true), 2, "GLB version");
  assert.equal(dv.getUint32(8, true), bytes.length, "GLB length header");
  const jsonLen = dv.getUint32(12, true);
  assert.equal(dv.getUint32(16, true), 0x4e4f534a, "JSON chunk");
  assert.equal(jsonLen % 4, 0, "JSON chunk 4-byte aligned");
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen)));
  const binStart = 20 + jsonLen;
  const binLen = dv.getUint32(binStart, true);
  assert.equal(dv.getUint32(binStart + 4, true), 0x004e4942, "BIN chunk");
  assert.equal(binLen % 4, 0, "BIN chunk 4-byte aligned");
  assert.equal(binStart + 8 + binLen, bytes.length, "chunks fill the file");
  return { json, binLen };
}

function readUsdz(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = bytes.length - 22;
  assert.equal(dv.getUint32(eocd, true), 0x06054b50, "EOCD");
  const count = dv.getUint16(eocd + 10, true);
  let cdOff = dv.getUint32(eocd + 16, true);
  const entries = [];
  for (let i = 0; i < count; i++) {
    assert.equal(dv.getUint32(cdOff, true), 0x02014b50, "central header");
    const method = dv.getUint16(cdOff + 10, true);
    const crc = dv.getUint32(cdOff + 16, true);
    const size = dv.getUint32(cdOff + 20, true);
    const nameLen = dv.getUint16(cdOff + 28, true);
    const localOff = dv.getUint32(cdOff + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(cdOff + 46, cdOff + 46 + nameLen));
    assert.equal(method, 0, `${name} must be stored (no compression)`);
    assert.equal(dv.getUint32(localOff, true), 0x04034b50, "local header");
    const lNameLen = dv.getUint16(localOff + 26, true);
    const lExtraLen = dv.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    assert.equal(dataStart % 64, 0, `${name} data offset ${dataStart} must be 64-byte aligned`);
    const data = bytes.subarray(dataStart, dataStart + size);
    assert.equal(crc32(data), crc, `${name} CRC`);
    entries.push({ name, data });
    cdOff += 46 + nameLen;
  }
  return entries;
}

function main() {
  // Path parsing & limits
  assert.equal(parseArPath("/ar/m/shk276/180x240x60.glb").model, "shk276");
  assert.equal(parseArPath("/ar/m/shk276/180x240x60.usdz").format, "usdz");
  assert.equal(parseArPath("/ar/m/ledger/180x240x60.glb").model, "ledger");
  assert.equal(parseArPath("/ar/m/ledger/180x240x60.usdz").format, "usdz");
  assert.equal(parseArPath("/ar/m/nightstand/50x55x45.glb").model, "nightstand");
  assert.equal(parseArPath("/ar/m/nightstand/50x55x45.usdz").format, "usdz");
  assert.deepEqual(parseArPath("/ar/m/walnut/180x240x60.glb"), {
    model: "walnut", w: 180, h: 240, d: 60, format: "glb",
  });
  assert.equal(parseArPath("/ar/m/walnut/180x240x60.usdz").format, "usdz");
  assert.equal(parseArPath("/ar/m/unknown/180x240x60.glb"), null);
  assert.equal(parseArPath("/ar/m/walnut/999x240x60.glb"), null);
  assert.equal(parseArPath("/index.html"), null);

  const kupeTexMap = {
    door: new Uint8Array(fs.readFileSync(path.join(pub, "assets", "kupe", "door-lacobel.png"))),
    carcass: new Uint8Array(fs.readFileSync(path.join(pub, "assets", "kupe", "carcass-laminate.png"))),
    aluminum: new Uint8Array(fs.readFileSync(path.join(pub, "assets", "kupe", "brushed-aluminum.png"))),
  };

  for (const model of ["kupe", "walnut", "loft", "cream", "oak", "graphite"]) {
    const png = new Uint8Array(fs.readFileSync(path.join(pub, "assets", "facade", `${model}.png`)));
    assert.deepEqual([...png.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], `${model} facade is a PNG`);
    const payload = model === "kupe" ? kupeTexMap : png;

    for (const [w, h, d] of [[180, 240, 60], [120, 220, 45], [240, 260, 60]]) {
      const spec = { model, w, h, d };

      const { json, binLen } = readGlb(buildGlb({ ...spec, format: "glb" }, payload));
      const pos = json.accessors[0];
      const close = (actual, expected, label) => {
        actual.forEach((v, i) => {
          assert.ok(Math.abs(v * 100 - expected[i]) < 0.01, `${label}[${i}] ${v * 100} != ${expected[i]}`);
        });
      };
      close(pos.max, [w / 2, h, d / 2], `${model} GLB carcass max`);
      close(pos.min, [-w / 2, 0, -d / 2], `${model} GLB carcass min`);
      if (model === "kupe") {
        assert.equal(json.materials.length, 6, "kupe GLB has 6 PBR materials");
        assert.equal(json.meshes[0].primitives.length, 6, "kupe GLB has 6 architectural primitives");
        assert.equal(json.images.length, 3, "kupe GLB embeds 3 PBR textures");
      } else {
        assert.equal(json.images[0].mimeType, "image/png");
        assert.ok(binLen > png.length, "GLB embeds the facade PNG");
      }

      const usda = buildUsda(spec, model === "kupe");
      assert.ok(usda.startsWith("#usda 1.0"));
      assert.match(usda, /upAxis = "Y"/);
      assert.match(usda, /metersPerUnit = 1/);
      if (model === "kupe") {
        assert.match(usda, /SilverMirrorMat/);
        assert.match(usda, /BrushedAluminumMat/);
        assert.match(usda, /CashmereLacobelMat/);
        assert.match(usda, /inputs:clearcoat/);
        assert.match(usda, /@door\.png@/);
      } else {
        assert.match(usda, /@facade\.png@/);
      }

      const entries = readUsdz(buildUsdzModel(spec, payload));
      if (model === "kupe") {
        assert.deepEqual(entries.map((e) => e.name), ["wardrobe.usda", "carcass.png", "aluminum.png", "door.png"]);
        assert.ok(new TextDecoder().decode(entries[0].data.subarray(0, 9)) === "#usda 1.0");
      } else {
        assert.deepEqual(entries.map((e) => e.name), ["wardrobe.usda", "facade.png"]);
        assert.ok(new TextDecoder().decode(entries[0].data.subarray(0, 9)) === "#usda 1.0");
        assert.equal(entries[1].data.length, png.length);
      }
    }
  }
  console.log("AR MODEL GENERATOR (GLB + USDZ) ASSERTIONS PASSED");
}

async function routing() {
  const calls = [];
  const env = {
    ASSETS: {
      async fetch(req) {
        const u = new URL(req instanceof Request ? req.url : req);
        calls.push(u.pathname);
        if (u.pathname.startsWith("/assets/facade/")) {
          const file = path.join(pub, u.pathname);
          return new Response(fs.readFileSync(file), { status: 200 });
        }
        return new Response("static", { status: 200 });
      },
    },
  };
  const glb = await worker.fetch(new Request("https://x.test/ar/m/oak/150x240x60.glb"), env);
  assert.equal(glb.status, 200);
  assert.equal(glb.headers.get("content-type"), "model/gltf-binary");
  readGlb(new Uint8Array(await glb.arrayBuffer()));

  const usdz = await worker.fetch(new Request("https://x.test/ar/m/oak/150x240x60.usdz"), env);
  assert.equal(usdz.headers.get("content-type"), "model/vnd.usdz+zip");
  readUsdz(new Uint8Array(await usdz.arrayBuffer()));

  const other = await worker.fetch(new Request("https://x.test/index.html"), env);
  assert.equal(await other.text(), "static", "non-AR paths fall through to static assets");
  console.log("AR WORKER ROUTING ASSERTIONS PASSED");
}

main();
await routing();
