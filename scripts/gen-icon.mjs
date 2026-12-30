import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.resolve(__dirname, '..', 'build');
fs.mkdirSync(buildDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function renderIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const badgeR = size * 0.44;
  const ringR = size * 0.24;
  const ringW = Math.max(1.2, size * 0.055);
  const dotR = size * 0.095;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter byte: None
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const outerAlpha = Math.max(0, Math.min(1, badgeR + 0.5 - dist));
      if (outerAlpha <= 0) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Subtle vertical emerald gradient for a crisp modern badge
      const t = y / Math.max(1, size - 1);
      const bgR = Math.round(16 * (1 - t) + 5 * t);
      const bgG = Math.round(185 * (1 - t) + 150 * t);
      const bgB = Math.round(129 * (1 - t) + 105 * t);

      const ringAlpha = Math.max(0, Math.min(1, 1 - Math.abs(dist - ringR) / ringW));
      const dotAlpha = Math.max(0, Math.min(1, dotR + 0.5 - dist));
      const whiteMix = Math.max(ringAlpha, dotAlpha);

      raw[idx] = Math.round(bgR * (1 - whiteMix) + 255 * whiteMix);
      raw[idx + 1] = Math.round(bgG * (1 - whiteMix) + 255 * whiteMix);
      raw[idx + 2] = Math.round(bgB * (1 - whiteMix) + 255 * whiteMix);
      raw[idx + 3] = Math.round(outerAlpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function buildIco(sizes) {
  const images = sizes.map((size) => ({ size, png: renderIconPng(size) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(images.length, 4);

  const dir = Buffer.alloc(16 * images.length);
  let offset = header.length + dir.length;

  images.forEach((img, i) => {
    const entry = i * 16;
    dir[entry] = img.size >= 256 ? 0 : img.size;
    dir[entry + 1] = img.size >= 256 ? 0 : img.size;
    dir[entry + 2] = 0; // colors
    dir[entry + 3] = 0; // reserved
    dir.writeUInt16LE(1, entry + 4); // planes
    dir.writeUInt16LE(32, entry + 6); // bpp
    dir.writeUInt32LE(img.png.length, entry + 8);
    dir.writeUInt32LE(offset, entry + 12);
    offset += img.png.length;
  });

  return Buffer.concat([header, dir, ...images.map((i) => i.png)]);
}

const icoPath = path.join(buildDir, 'icon.ico');
fs.writeFileSync(icoPath, buildIco([16, 32, 48, 256]));
console.log(`Generated ${icoPath}`);

const pngPath = path.join(buildDir, 'icon.png');
fs.writeFileSync(pngPath, renderIconPng(512));
console.log(`Generated ${pngPath}`);
