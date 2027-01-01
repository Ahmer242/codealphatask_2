import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import sharp from 'sharp';

const PORT = 3017;

function requestRaw(urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        path: urlPath,
        method: 'GET',
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const res = await requestRaw('/');
      if (res.status > 0) return;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Timed out waiting for next start');
}

function assert(condition, message) {
  if (!condition) throw new Error(`Assertion failed: ${message}`);
}

async function main() {
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });

  try {
    await waitForServer();

    const homeRes = await requestRaw('/');
    assert(homeRes.status === 200, `Home returned ${homeRes.status}`);
    const homeHtml = homeRes.body.toString('utf8');

    const headLinks = homeHtml.match(/<link\b[^>]*>/gi) ?? [];
    const iconLinks = headLinks.filter((tag) => /rel=["'](?:icon|shortcut icon|apple-touch-icon|manifest)["']/i.test(tag));
    console.log('HTML head icon & manifest links:\n' + iconLinks.join('\n'));

    assert(iconLinks.some((tag) => /href=["']\/favicon\.ico/i.test(tag)), 'Missing /favicon.ico link in <head>');
    assert(iconLinks.some((tag) => /href=["']\/icon\.png/i.test(tag)), 'Missing /icon.png link in <head>');
    assert(iconLinks.some((tag) => /href=["']\/icon1\.svg/i.test(tag)), 'Missing /icon1.svg link in <head>');
    assert(iconLinks.some((tag) => /href=["']\/apple-icon\.png/i.test(tag)), 'Missing /apple-icon.png link in <head>');
    assert(iconLinks.some((tag) => /href=["']\/manifest\.webmanifest["']/i.test(tag)), 'Missing /manifest.webmanifest link in <head>');

    // 1. /favicon.ico
    const favRes = await requestRaw('/favicon.ico');
    assert(favRes.status === 200, `/favicon.ico returned ${favRes.status}`);
    const icoCount = favRes.body.readUInt16LE(4);
    const icoSizes = [];
    for (let i = 0; i < icoCount; i += 1) {
      icoSizes.push(`${favRes.body.readUInt8(6 + i * 16)}x${favRes.body.readUInt8(6 + i * 16 + 1)}`);
    }
    console.log(`/favicon.ico -> status=${favRes.status}, bytes=${favRes.body.length}, sizes=${icoSizes.join(',')}`);
    assert(icoCount === 3, `Expected 3 ICO sizes, got ${icoCount}`);

    // 2. /icon.png
    const iconPngRes = await requestRaw('/icon.png');
    assert(iconPngRes.status === 200, `/icon.png returned ${iconPngRes.status}`);
    const iconPngMeta = await sharp(iconPngRes.body).metadata();
    console.log(`/icon.png -> status=${iconPngRes.status}, size=${iconPngMeta.width}x${iconPngMeta.height}`);
    assert(iconPngMeta.width === 192 && iconPngMeta.height === 192, 'Unexpected /icon.png dimensions');

    // 3. /icon1.svg
    const iconSvgRes = await requestRaw('/icon1.svg');
    const iconSvgText = iconSvgRes.body.toString('utf8');
    console.log(`/icon1.svg -> status=${iconSvgRes.status}, contentType=${iconSvgRes.headers['content-type']}`);
    assert(iconSvgRes.status === 200, `/icon1.svg returned ${iconSvgRes.status}`);
    assert(iconSvgText.includes('prefers-color-scheme: dark'), '/icon1.svg missing prefers-color-scheme rule');

    // 4. /apple-icon.png
    const appleRes = await requestRaw('/apple-icon.png');
    assert(appleRes.status === 200, `/apple-icon.png returned ${appleRes.status}`);
    const appleMeta = await sharp(appleRes.body).metadata();
    const appleStats = await sharp(appleRes.body).stats();
    console.log(`/apple-icon.png -> status=${appleRes.status}, size=${appleMeta.width}x${appleMeta.height}, alphaMin=${appleStats.channels[3]?.min ?? 255}`);
    assert(appleMeta.width === 180 && appleMeta.height === 180, 'Expected 180x180 apple-icon');
    assert((appleStats.channels[3]?.min ?? 255) === 255, 'apple-icon must be opaque');

    // 5. /manifest.webmanifest
    const manifestRes = await requestRaw('/manifest.webmanifest');
    assert(manifestRes.status === 200, `/manifest.webmanifest returned ${manifestRes.status}`);
    const manifest = JSON.parse(manifestRes.body.toString('utf8'));
    console.log('/manifest.webmanifest:', JSON.stringify(manifest));
    assert(manifest.name && manifest.short_name, 'Manifest missing name/short_name');
    assert(manifest.start_url === '/', 'Manifest start_url must be /');
    assert(manifest.display === 'standalone', 'Manifest display must be standalone');
    assert(manifest.theme_color === '#163B66', 'Manifest theme_color mismatch');
    assert(manifest.background_color === '#F8FCFF', 'Manifest background_color mismatch');
    assert(Array.isArray(manifest.categories) && manifest.categories.includes('shopping'), 'Manifest must include shopping category');
    assert(Array.isArray(manifest.icons) && manifest.icons.length === 3, 'Manifest must define 3 icons');

    for (const icon of manifest.icons) {
      const iconRes = await requestRaw(icon.src);
      assert(iconRes.status === 200, `Manifest icon ${icon.src} returned ${iconRes.status}`);
      const meta = await sharp(iconRes.body).metadata();
      const [expectedW, expectedH] = icon.sizes.split('x').map(Number);
      assert(meta.width === expectedW && meta.height === expectedH, `${icon.src} size mismatch`);
      console.log(`Manifest icon ${icon.src} -> status=${iconRes.status}, size=${meta.width}x${meta.height}, purpose=${icon.purpose}`);
    }

    console.log('\nALL ICON & MANIFEST CHECKS PASSED.');
  } finally {
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
