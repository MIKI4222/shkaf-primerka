import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");
const stagingDir =
  "C:\\Users\\User\\.gemini\\antigravity\\brain\\9db4ad78-a0a1-46ee-bced-2eab1869b7f1\\scratch\\staging-png";
const outDir = path.join(projectRoot, "public", "assets");

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) {
    throw new Error("Input file is not a valid PNG");
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idatChunks = [];

  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    const data = buf.subarray(offset + 8, offset + 8 + len);

    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
      if (bitDepth !== 8 || interlace !== 0) {
        throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, interlace=${interlace}`);
      }
      if (colorType !== 2 && colorType !== 6) {
        throw new Error(`Unsupported PNG colorType=${colorType} (expected 2 or 6)`);
      }
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }

    offset += 12 + len;
  }

  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const expectedLen = height * (1 + stride);
  if (raw.length < expectedLen) {
    throw new Error(`Truncated PNG IDAT payload (${raw.length} < ${expectedLen})`);
  }

  const prev = new Uint8Array(stride);
  const curr = new Uint8Array(stride);
  const rgba = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + stride);
    const filter = raw[rowStart];

    for (let i = 0; i < stride; i++) {
      const x = raw[rowStart + 1 + i];
      const a = i >= channels ? curr[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;

      let recon = 0;
      if (filter === 0) recon = x;
      else if (filter === 1) recon = (x + a) & 0xff;
      else if (filter === 2) recon = (x + b) & 0xff;
      else if (filter === 3) recon = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) recon = (x + paethPredictor(a, b, c)) & 0xff;
      else throw new Error(`Unsupported PNG filter=${filter}`);

      curr[i] = recon;
    }

    const outRow = y * width * 4;
    if (channels === 4) {
      rgba.set(curr, outRow);
    } else {
      for (let x = 0; x < width; x++) {
        const si = x * 3;
        const di = outRow + x * 4;
        rgba[di] = curr[si];
        rgba[di + 1] = curr[si + 1];
        rgba[di + 2] = curr[si + 2];
        rgba[di + 3] = 255;
      }
    }

    prev.set(curr);
  }

  return { width, height, rgba };
}

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));

  // Use filter 1 (Sub) for crisp compression on solid/smooth regions
  for (let y = 0; y < height; y++) {
    const outRow = y * (1 + stride);
    const inRow = y * stride;
    raw[outRow] = 1;
    for (let i = 0; i < stride; i++) {
      const left = i >= 4 ? rgba[inRow + i - 4] : 0;
      raw[outRow + 1 + i] = (rgba[inRow + i] - left) & 0xff;
    }
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    PNG_SIG,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function colorDist(rgba, idx, bg) {
  const o = idx * 4;
  const dr = rgba[o] - bg[0];
  const dg = rgba[o + 1] - bg[1];
  const db = rgba[o + 2] - bg[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function isNeutralLightShadow(rgba, idx, bg) {
  // Only applied for pure white cycloramas to eat ultra-faint floor contact shadows
  if (bg[0] < 245 || bg[1] < 245 || bg[2] < 245) return false;
  const o = idx * 4;
  const r = rgba[o];
  const g = rgba[o + 1];
  const b = rgba[o + 2];
  const min = Math.min(r, g, b);
  const max = Math.max(r, g, b);
  return min >= 224 && max - min <= 14;
}

function isCoolGrayBackdrop(rgba, idx) {
  const o = idx * 4;
  const r = rgba[o];
  const g = rgba[o + 1];
  const b = rgba[o + 2];
  const min = Math.min(r, g, b);
  const max = Math.max(r, g, b);
  return b - r >= -1 && min >= 145 && max - min <= 18;
}

function cutoutWardrobe(srcPath, dstPath, options) {
  const { tolerance, padPx = 4, coolGray = false } = options;
  const buf = fs.readFileSync(srcPath);
  const { width, height, rgba } = decodePng(buf);

  // Sample average of 4 corners for true studio background color
  const corners = [
    0,
    width - 1,
    (height - 1) * width,
    height * width - 1,
  ];
  const bg = [0, 0, 0];
  for (const c of corners) {
    bg[0] += rgba[c * 4];
    bg[1] += rgba[c * 4 + 1];
    bg[2] += rgba[c * 4 + 2];
  }
  bg[0] = Math.round(bg[0] / 4);
  bg[1] = Math.round(bg[1] / 4);
  bg[2] = Math.round(bg[2] / 4);

  const total = width * height;
  const isBg = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  function matchesBg(idx) {
    return (
      colorDist(rgba, idx, bg) <= tolerance ||
      isNeutralLightShadow(rgba, idx, bg) ||
      (coolGray && isCoolGrayBackdrop(rgba, idx))
    );
  }

  function trySeed(idx) {
    if (!isBg[idx] && matchesBg(idx)) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  }

  for (let x = 0; x < width; x++) {
    trySeed(x);
    trySeed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    trySeed(y * width);
    trySeed(y * width + (width - 1));
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    if (x > 0) trySeed(idx - 1);
    if (x + 1 < width) trySeed(idx + 1);
    if (y > 0) trySeed(idx - width);
    if (y + 1 < height) trySeed(idx + width);
  }

  // Clear flood-filled background pixels
  for (let i = 0; i < total; i++) {
    if (isBg[i]) {
      rgba[i * 4 + 3] = 0;
    }
  }

  // Pass 1: Anti-alias & defringe 1px boundary pixels next to removed background
  const softTolerance = tolerance * 1.45;
  const featherTargets = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (isBg[idx]) continue;

      let bgNeighbors = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          if (isBg[(y + dy) * width + (x + dx)]) bgNeighbors++;
        }
      }

      if (bgNeighbors > 0) {
        featherTargets.push({ idx, bgNeighbors });
      }
    }
  }

  for (const { idx, bgNeighbors } of featherTargets) {
    const o = idx * 4;
    const d = colorDist(rgba, idx, bg);
    const ratio = Math.min(1, d / softTolerance);
    const edgeFactor = Math.max(0.15, 1 - bgNeighbors / 10);
    const nextAlpha = Math.round(255 * Math.min(1, ratio * 0.7 + edgeFactor * 0.3));
    rgba[o + 3] = Math.min(255, Math.max(0, nextAlpha));

    // Gentle color defringing toward foreground when semi-transparent
    if (nextAlpha > 0 && nextAlpha < 235) {
      const aNorm = nextAlpha / 255;
      for (let c = 0; c < 3; c++) {
        const unmixed = (rgba[o + c] - (1 - aNorm) * bg[c]) / aNorm;
        rgba[o + c] = Math.max(0, Math.min(255, Math.round(unmixed)));
      }
    }
  }

  // Pass 2: Soft alpha smoothing along boundary fringe only
  const alphaCopy = new Uint8Array(total);
  for (let i = 0; i < total; i++) alphaCopy[i] = rgba[i * 4 + 3];
  for (const { idx } of featherTargets) {
    const x = idx % width;
    const y = (idx - x) / width;
    let sum = 0;
    let count = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        sum += alphaCopy[(y + dy) * width + (x + dx)];
        count++;
      }
    }
    rgba[idx * 4 + 3] = Math.round((alphaCopy[idx] * 2 + sum / count) / 3);
  }

  // Tight bounding box crop around non-transparent silhouette
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > 12) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error(`Empty cutout for ${srcPath}`);
  }

  const cropX0 = Math.max(0, minX - padPx);
  const cropY0 = Math.max(0, minY - padPx);
  const cropX1 = Math.min(width - 1, maxX + padPx);
  const cropY1 = Math.min(height - 1, maxY + padPx);
  const cropW = cropX1 - cropX0 + 1;
  const cropH = cropY1 - cropY0 + 1;

  const cropped = new Uint8Array(cropW * cropH * 4);
  for (let y = 0; y < cropH; y++) {
    const srcStart = ((cropY0 + y) * width + cropX0) * 4;
    const dstStart = y * cropW * 4;
    cropped.set(rgba.subarray(srcStart, srcStart + cropW * 4), dstStart);
  }

  const outBuf = encodePng(cropW, cropH, cropped);
  fs.writeFileSync(dstPath, outBuf);
  return {
    srcSize: `${width}x${height}`,
    croppedSize: `${cropW}x${cropH}`,
    bgColor: `rgb(${bg.join(",")})`,
    bytes: outBuf.length,
  };
}

function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const jobs = [
    { name: "loft", tolerance: 34 },
    { name: "cream", tolerance: 18, coolGray: true },
    { name: "walnut", tolerance: 30 },
    { name: "oak", tolerance: 30 },
    { name: "white", tolerance: 14 },
    { name: "graphite", tolerance: 32 },
  ];

  for (const job of jobs) {
    const src = path.join(stagingDir, `${job.name}.png`);
    const dst = path.join(outDir, `wardrobe-${job.name}.png`);
    const info = cutoutWardrobe(src, dst, {
      tolerance: job.tolerance,
      padPx: 4,
      coolGray: !!job.coolGray,
    });
    console.log(`Cutout wardrobe-${job.name}.png:`, info);
  }
}

export { decodePng, encodePng };

if (process.argv[1] && path.basename(process.argv[1]) === "cutout-png.mjs") {
  main();
}
