import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SOURCE_LOGO = path.join(process.cwd(), 'public', 'images', 'logo.png');
const APP_DIR = path.join(process.cwd(), 'app');
const PUBLIC_ICONS_DIR = path.join(process.cwd(), 'public', 'icons');

const IVORY_BG = { r: 248, g: 252, b: 255, alpha: 1 }; // #F8FCFF
const M_CROP = { left: 0, top: 0, width: 79, height: 67 };

async function extractMonogramBuffer() {
  const trimmedLogo = await sharp(SOURCE_LOGO).trim().toBuffer();
  return sharp(trimmedLogo).extract(M_CROP).trim().png().toBuffer();
}

async function renderSquareIcon(monogramBuffer, size, { fillRatio, rounded = false }) {
  const targetMarkSize = Math.round(size * fillRatio);
  const resizedMark = await sharp(monogramBuffer)
    .resize({
      width: targetMarkSize,
      height: targetMarkSize,
      fit: 'inside',
      kernel: sharp.kernel.lanczos3,
    })
    .png()
    .toBuffer();

  const background = rounded
    ? Buffer.from(
        `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg">
          <rect x="0" y="0" width="${size}" height="${size}" rx="${Math.round(size * 0.22)}" fill="#F8FCFF"/>
          <rect x="0.5" y="0.5" width="${size - 1}" height="${size - 1}" rx="${Math.round(size * 0.22)}" fill="none" stroke="#DCEAF1" stroke-width="1"/>
        </svg>`,
      )
    : {
        create: {
          width: size,
          height: size,
          channels: 4,
          background: IVORY_BG,
        },
      };

  const pipeline = sharp(background).composite([{ input: resizedMark, gravity: 'center' }]);
  return (rounded ? pipeline : pipeline.flatten({ background: IVORY_BG }))
    .png()
    .toBuffer();
}

function encodeBmpInIcoFrame(rgbaBuffer, size) {
  // ICO BMP DIB header (BITMAPINFOHEADER = 40 bytes), height is doubled for XOR + AND masks
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12); // planes
  header.writeUInt16LE(32, 14); // 32bpp BGRA
  header.writeUInt32LE(0, 16); // BI_RGB
  header.writeUInt32LE(size * size * 4, 20);

  // Pixel data is stored bottom-up in BGRA order
  const xorMask = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const srcRow = size - 1 - y;
    for (let x = 0; x < size; x += 1) {
      const srcIdx = (srcRow * size + x) * 4;
      const dstIdx = (y * size + x) * 4;
      xorMask[dstIdx] = rgbaBuffer[srcIdx + 2]; // B
      xorMask[dstIdx + 1] = rgbaBuffer[srcIdx + 1]; // G
      xorMask[dstIdx + 2] = rgbaBuffer[srcIdx]; // R
      xorMask[dstIdx + 3] = rgbaBuffer[srcIdx + 3]; // A
    }
  }

  // 1bpp AND mask, rows padded to 4-byte boundary (all 0 since alpha channel controls transparency)
  const andRowBytes = Math.ceil(size / 32) * 4;
  const andMask = Buffer.alloc(andRowBytes * size);

  return Buffer.concat([header, xorMask, andMask]);
}

async function buildMultiSizeIco(monogramBuffer, sizes) {
  const frames = [];
  for (const size of sizes) {
    const iconPng = await renderSquareIcon(monogramBuffer, size, {
      fillRatio: size <= 16 ? 0.72 : 0.68,
      rounded: true,
    });
    const { data: rgba } = await sharp(iconPng).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    frames.push({ size, dib: encodeBmpInIcoFrame(rgba, size) });
  }

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(frames.length, 4);

  const dirEntries = [];
  let offset = 6 + frames.length * 16;
  for (const frame of frames) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(frame.size === 256 ? 0 : frame.size, 0);
    entry.writeUInt8(frame.size === 256 ? 0 : frame.size, 1);
    entry.writeUInt8(0, 2); // color palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(frame.dib.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += frame.dib.length;
  }

  return Buffer.concat([header, ...dirEntries, ...frames.map((f) => f.dib)]);
}

async function main() {
  await fs.mkdir(PUBLIC_ICONS_DIR, { recursive: true });
  const monogram = await extractMonogramBuffer();

  // app/icon.png (192x192 rounded mark)
  const appIcon = await renderSquareIcon(monogram, 192, { fillRatio: 0.66, rounded: true });
  await fs.writeFile(path.join(APP_DIR, 'icon.png'), appIcon);

  // app/apple-icon.png (180x180 opaque brand ivory background)
  const appleIcon = await renderSquareIcon(monogram, 180, { fillRatio: 0.62, rounded: false });
  await fs.writeFile(path.join(APP_DIR, 'apple-icon.png'), appleIcon);

  // app/favicon.ico (multi-size 16, 32, 48)
  const faviconIco = await buildMultiSizeIco(monogram, [16, 32, 48]);
  await fs.writeFile(path.join(APP_DIR, 'favicon.ico'), faviconIco);

  // PWA manifest icons (192 any, 512 any, 512 maskable inside safe zone)
  const manifest192 = await renderSquareIcon(monogram, 192, { fillRatio: 0.65, rounded: false });
  await fs.writeFile(path.join(PUBLIC_ICONS_DIR, 'icon-192.png'), manifest192);

  const manifest512 = await renderSquareIcon(monogram, 512, { fillRatio: 0.65, rounded: false });
  await fs.writeFile(path.join(PUBLIC_ICONS_DIR, 'icon-512.png'), manifest512);

  const manifest512Maskable = await renderSquareIcon(monogram, 512, { fillRatio: 0.5, rounded: false });
  await fs.writeFile(path.join(PUBLIC_ICONS_DIR, 'icon-512-maskable.png'), manifest512Maskable);

  console.log('Generated app/icon.png, app/apple-icon.png, app/favicon.ico, and public/icons/icon-{192,512,512-maskable}.png');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
