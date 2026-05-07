import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const iconsDir = resolve(packageRoot, 'public/icons');
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const sizes = [16, 32, 48, 128] as const;
const fill = { red: 42, green: 103, blue: 255, alpha: 255 };

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;

  for (const byte of buffer) {
    crc ^= byte;

    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const typeBuffer = Buffer.from(type, 'ascii');
  const lengthBuffer = Buffer.alloc(4);
  lengthBuffer.writeUInt32BE(data.length, 0);

  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);

  return Buffer.concat([lengthBuffer, typeBuffer, data, crcBuffer]);
}

function makeImageHeader(size: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA color type
  header[10] = 0; // deflate compression
  header[11] = 0; // adaptive filtering
  header[12] = 0; // no interlace

  return header;
}

function makePixelData(size: number): Buffer {
  const bytesPerPixel = 4;
  const stride = 1 + size * bytesPerPixel;
  const data = Buffer.alloc(stride * size);

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * stride;
    data[rowStart] = 0;

    for (let x = 0; x < size; x += 1) {
      const pixelStart = rowStart + 1 + x * bytesPerPixel;
      data[pixelStart] = fill.red;
      data[pixelStart + 1] = fill.green;
      data[pixelStart + 2] = fill.blue;
      data[pixelStart + 3] = fill.alpha;
    }
  }

  return data;
}

function makePng(size: number): Buffer {
  return Buffer.concat([
    pngSignature,
    chunk('IHDR', makeImageHeader(size)),
    chunk('IDAT', deflateSync(makePixelData(size))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function run(): Promise<void> {
  await mkdir(iconsDir, { recursive: true });

  await Promise.all(
    sizes.map((size) => writeFile(resolve(iconsDir, `icon-${size}.png`), makePng(size))),
  );
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
