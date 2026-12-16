#!/usr/bin/env node
// Turns desktop/assets/branding/meaat.png into desktop/build/icon.ico with
// 256, 128, 64, 48, 32 and 16 px entries, each a PNG inside the ICO (valid
// on Windows Vista and later). Node built-ins only: zlib for inflate and
// deflate, a small PNG decoder for 8-bit non-interlaced images, and a box
// filter to scale down (it averages the source pixels under each target
// pixel, which reads better than nearest-neighbour at 16 and 32 px).
// A non-square logo is centred on a transparent square.
// If meaat.png is missing, prints a notice and exits 0: electron-builder
// then uses its default icon.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync, deflateSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const DESKTOP = join(HERE, '..');
export const SIZES = [256, 128, 64, 48, 32, 16];

// ---- PNG decode -------------------------------------------------------------------

export function decodePng(buf) {
  const SIG = '89504e470d0a1a0a';
  if (buf.subarray(0, 8).toString('hex') !== SIG) throw new Error('not a PNG file');
  let off = 8;
  let ihdr = null;
  let palette = null;
  let trns = null;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') {
      ihdr = { w: data.readUInt32BE(0), h: data.readUInt32BE(4), depth: data[8], color: data[9], interlace: data[12] };
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!ihdr) throw new Error('PNG has no IHDR');
  const { w, h, depth, color, interlace } = ihdr;
  if (depth !== 8) throw new Error(`only 8-bit PNGs are supported (got ${depth}-bit)`);
  if (interlace !== 0) throw new Error('interlaced PNGs are not supported');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[color];
  if (!channels) throw new Error(`unsupported PNG colour type ${color}`);
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const px = Buffer.alloc(stride * h);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = px.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let v = line[i];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (f !== 0) throw new Error(`bad PNG filter ${f}`);
      cur[i] = v & 255;
    }
    prev = cur;
  }
  const rgba = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    let r; let g; let b; let a = 255;
    if (color === 0) { r = g = b = px[i]; }
    else if (color === 4) { r = g = b = px[i * 2]; a = px[i * 2 + 1]; }
    else if (color === 2) { r = px[i * 3]; g = px[i * 3 + 1]; b = px[i * 3 + 2]; }
    else if (color === 6) { r = px[i * 4]; g = px[i * 4 + 1]; b = px[i * 4 + 2]; a = px[i * 4 + 3]; }
    else {
      const k = px[i];
      if (!palette) throw new Error('palette PNG without PLTE');
      r = palette[k * 3]; g = palette[k * 3 + 1]; b = palette[k * 3 + 2];
      if (trns && k < trns.length) a = trns[k];
    }
    rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = a;
  }
  return { w, h, rgba };
}

// ---- PNG encode ------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePng({ w, h, rgba }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- scaling ---------------------------------------------------------------------

// Centre the image on a transparent square canvas.
export function squareUp({ w, h, rgba }) {
  const s = Math.max(w, h);
  const out = Buffer.alloc(s * s * 4);
  const ox = (s - w) >> 1; const oy = (s - h) >> 1;
  for (let y = 0; y < h; y++) rgba.copy(out, ((y + oy) * s + ox) * 4, y * w * 4, (y + 1) * w * 4);
  return { w: s, h: s, rgba: out };
}

// Box filter: each target pixel averages the source block under it
// (alpha-weighted so transparent padding does not darken the edges).
export function scaleDown(img, size) {
  const { w, h, rgba } = img;
  const out = Buffer.alloc(size * size * 4);
  for (let ty = 0; ty < size; ty++) {
    const y0 = Math.floor((ty * h) / size); const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * h) / size));
    for (let tx = 0; tx < size; tx++) {
      const x0 = Math.floor((tx * w) / size); const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * w) / size));
      let r = 0; let g = 0; let b = 0; let a = 0; let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * w + x) * 4; const al = rgba[i + 3];
          r += rgba[i] * al; g += rgba[i + 1] * al; b += rgba[i + 2] * al; a += al; n++;
        }
      }
      const o = (ty * size + tx) * 4;
      if (a > 0) { out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); }
      out[o + 3] = Math.round(a / n);
    }
  }
  return { w: size, h: size, rgba: out };
}

// ---- ICO -------------------------------------------------------------------------

export function buildIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(({ size, data }, i) => {
    const d = i * 16;
    dir[d] = size >= 256 ? 0 : size; dir[d + 1] = size >= 256 ? 0 : size;
    dir[d + 2] = 0; dir[d + 3] = 0;
    dir.writeUInt16LE(1, d + 4); dir.writeUInt16LE(32, d + 6);
    dir.writeUInt32LE(data.length, d + 8); dir.writeUInt32LE(offset, d + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

export function makeIcon(srcPng) {
  const square = squareUp(decodePng(srcPng));
  return buildIco(SIZES.map((size) => ({ size, data: encodePng(scaleDown(square, size)) })));
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const src = process.argv[2] || join(DESKTOP, 'assets', 'branding', 'meaat.png');
  const out = process.argv[3] || join(DESKTOP, 'build', 'icon.ico');
  if (!existsSync(src)) {
    console.log(`make-icon: ${src} not found; skipping, electron-builder will use its default icon`);
    process.exit(0);
  }
  try {
    const ico = makeIcon(readFileSync(src));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, ico);
    console.log(`make-icon: wrote ${out} (${SIZES.join(', ')} px, ${ico.length} bytes)`);
  } catch (e) {
    console.log(`make-icon: could not convert ${src}: ${e.message}; skipping, electron-builder will use its default icon`);
  }
}
