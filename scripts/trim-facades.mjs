// Crops each cut-out wardrobe photo to its real silhouette and flattens it onto
// the cabinet's base colour. The result is an OPAQUE facade texture that exactly
// fills the front face of the 3D box (used by the AR model generator).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng, encodePng } from "./cutout-png.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assets = path.resolve(__dirname, "..", "public", "assets");
const outDir = path.join(assets, "facade");

const BASE_COLORS = {
  walnut: [72, 44, 24],
  loft: [44, 33, 26],
  cream: [214, 203, 187],
  oak: [190, 156, 112],
  graphite: [44, 47, 53],
};

function trimOne(name) {
  const { width, height, rgba } = decodePng(fs.readFileSync(path.join(assets, `wardrobe-${name}.png`)));
  const rowMin = Math.max(8, Math.floor(width * 0.14));
  const colMin = Math.max(8, Math.floor(height * 0.14));
  const solid = (x, y) => rgba[(y * width + x) * 4 + 3] > 180;

  let minY = 0;
  let maxY = height - 1;
  const rowCount = (y) => {
    let c = 0;
    for (let x = 0; x < width; x++) if (solid(x, y)) c++;
    return c;
  };
  while (minY < height && rowCount(minY) < rowMin) minY++;
  while (maxY > minY && rowCount(maxY) < rowMin) maxY--;

  const colCount = (x) => {
    let c = 0;
    for (let y = minY; y <= maxY; y++) if (solid(x, y)) c++;
    return c;
  };
  let minX = 0;
  let maxX = width - 1;
  while (minX < width && colCount(minX) < colMin) minX++;
  while (maxX > minX && colCount(maxX) < colMin) maxX--;

  const padX = Math.min(3, Math.floor((maxX - minX) * 0.005));
  const padY = Math.min(3, Math.floor((maxY - minY) * 0.004));
  const sx = minX + padX;
  const sy = minY + padY;
  const sw = maxX - minX + 1 - padX * 2;
  const sh = maxY - minY + 1 - padY * 2;

  const [br, bg, bb] = BASE_COLORS[name];
  const out = Buffer.alloc(sw * sh * 4);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const si = ((sy + y) * width + (sx + x)) * 4;
      const di = (y * sw + x) * 4;
      const a = rgba[si + 3] / 255;
      out[di] = Math.round(rgba[si] * a + br * (1 - a));
      out[di + 1] = Math.round(rgba[si + 1] * a + bg * (1 - a));
      out[di + 2] = Math.round(rgba[si + 2] * a + bb * (1 - a));
      out[di + 3] = 255;
    }
  }

  fs.writeFileSync(path.join(outDir, `${name}.png`), encodePng(sw, sh, out));
  return { name, from: `${width}x${height}`, crop: [sx, sy, sw, sh], bytes: fs.statSync(path.join(outDir, `${name}.png`)).size };
}

fs.mkdirSync(outDir, { recursive: true });
for (const name of Object.keys(BASE_COLORS)) {
  console.log(trimOne(name));
}
