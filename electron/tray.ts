import zlib from 'node:zlib';
import { nativeImage, NativeImage } from 'electron';

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a cross-platform 32x32 PNG tray icon using pure Node APIs.
 * Active+proxy uses emerald, active-only uses blue, stopped uses slate.
 */
export function createTrayIcon(active: boolean, proxyOn: boolean): NativeImage {
  const size = 32;
  const raw = Buffer.alloc((size * 4 + 1) * size);

  const bg: [number, number, number] = !active
    ? [100, 116, 139] // slate-500
    : proxyOn
      ? [16, 185, 129] // emerald-500
      : [59, 130, 246]; // blue-500

  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < size; x++) {
      const idx = row + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      const outerAlpha = Math.max(0, Math.min(1, 13.5 - dist));
      if (outerAlpha <= 0) continue;

      const ringAlpha = Math.max(0, Math.min(1, 1 - Math.abs(dist - 6.8) / 1.45));
      const dotAlpha = Math.max(0, Math.min(1, 3.0 - dist));
      const whiteMix = Math.max(ringAlpha, dotAlpha);

      raw[idx] = Math.round(bg[0] * (1 - whiteMix) + 255 * whiteMix);
      raw[idx + 1] = Math.round(bg[1] * (1 - whiteMix) + 255 * whiteMix);
      raw[idx + 2] = Math.round(bg[2] * (1 - whiteMix) + 255 * whiteMix);
      raw[idx + 3] = Math.round(outerAlpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);

  return nativeImage.createFromBuffer(png);
}
