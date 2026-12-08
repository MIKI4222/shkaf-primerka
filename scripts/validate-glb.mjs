// Independent spec validation of generated GLB files with the Khronos glTF-Validator.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import validator from "gltf-validator";
import { buildGlb } from "../public/_worker.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pub = path.resolve(__dirname, "..", "public");

const kupeTexMap = {
  door: new Uint8Array(fs.readFileSync(path.join(pub, "assets", "kupe", "door-lacobel.png"))),
  carcass: new Uint8Array(fs.readFileSync(path.join(pub, "assets", "kupe", "carcass-laminate.png"))),
  aluminum: new Uint8Array(fs.readFileSync(path.join(pub, "assets", "kupe", "brushed-aluminum.png"))),
};

let failed = false;
for (const model of ["kupe", "walnut", "loft", "cream", "oak", "graphite"]) {
  const payload =
    model === "kupe"
      ? kupeTexMap
      : new Uint8Array(fs.readFileSync(path.join(pub, "assets", "facade", `${model}.png`)));
  const glb = buildGlb({ model, w: 180, h: 240, d: 60, format: "glb" }, payload);
  const report = await validator.validateBytes(glb);
  const { numErrors, numWarnings, messages } = report.issues;
  console.log(model, "errors:", numErrors, "warnings:", numWarnings);
  if (numErrors > 0) {
    failed = true;
    console.log(messages.filter((m) => m.severity === 0));
  }
}
const shkGlb = new Uint8Array(fs.readFileSync(path.join(pub, "assets", "shk276", "wardrobe.glb")));
const shkReport = await validator.validateBytes(shkGlb);
console.log("shk276 (external Sketchfab GLB) errors:", shkReport.issues.numErrors, "warnings:", shkReport.issues.numWarnings);
if (failed) process.exit(1);
console.log("KHRONOS glTF-VALIDATOR: NO ERRORS");
