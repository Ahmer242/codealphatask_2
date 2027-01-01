import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = 3015;
const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://mivessora-ecommerce.vercel.app').replace(/\/+$/, '');

function loadDotEnv() {
  if (!fs.existsSync('.env')) return;
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([^=#]+)=\s*(?:"([^"]*)"|'([^']*)'|([^#]*))\s*(?:#.*)?$/);
    if (match) {
      const key = match[1].trim();
      if (!process.env[key]) {
        process.env[key] = (match[2] ?? match[3] ?? match[4] ?? '').trim();
      }
    }
  }
}

function requestRaw(urlPath, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        path: urlPath,
        method,
        headers,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function startServer(vercelEnv) {
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  const env = { ...process.env };
  if (vercelEnv === undefined) {
    delete env.VERCEL_ENV;
  } else {
    env.VERCEL_ENV = vercelEnv;
  }

  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env,
  });

  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      const res = await requestRaw('/robots.txt');
      if (res.status > 0) return server;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  server.kill();
  throw new Error(`Timed out waiting for next start (VERCEL_ENV=${vercelEnv})`);
}

async function stopServer(server) {
  if (!server || server.killed) return;
  server.kill();
  await new Promise((r) => setTimeout(r, 400));
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

async function testPreviewMode() {
  console.log('--- Testing Preview Mode (VERCEL_ENV=preview) ---');
  const server = await startServer('preview');
  try {
    const robotsRes = await requestRaw('/robots.txt');
    console.log('Preview /robots.txt status:', robotsRes.status);
    console.log(robotsRes.body.trim());
    assert(robotsRes.status === 200, 'Preview /robots.txt must return 200');
    assert(robotsRes.body.includes('Disallow: /'), 'Preview /robots.txt must disallow /');
    assert(!robotsRes.body.includes('Allow: /'), 'Preview /robots.txt must not allow /');

    for (const checkPath of ['/', '/products', '/robots.txt', '/sitemap.xml']) {
      const res = await requestRaw(checkPath);
      const xRobots = res.headers['x-robots-tag'];
      console.log(`Preview ${checkPath} -> status=${res.status}, X-Robots-Tag=${xRobots}`);
      assert(
        typeof xRobots === 'string' && xRobots.toLowerCase().includes('noindex'),
        `Preview ${checkPath} missing X-Robots-Tag: noindex`,
      );
    }
  } finally {
    await stopServer(server);
  }
}

async function testProductionModeAndRevalidation() {
  console.log('\n--- Testing Production Mode (VERCEL_ENV=production) ---');
  const server = await startServer('production');
  let createdProductId = null;
  let adminCookie = '';

  try {
    const robotsRes = await requestRaw('/robots.txt');
    console.log('Prod /robots.txt status:', robotsRes.status);
    console.log(robotsRes.body.trim());
    assert(robotsRes.status === 200, 'Prod /robots.txt must return 200');
    for (const expected of [
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /cart',
      'Disallow: /checkout',
      'Disallow: /account',
      'Disallow: /login',
      'Disallow: /register',
      'Disallow: /forgot-password',
      'Disallow: /admin',
      'Disallow: /wishlist',
      'Disallow: /search',
      'Disallow: /*?*',
      `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    ]) {
      assert(robotsRes.body.includes(expected), `Prod /robots.txt missing "${expected}"`);
    }

    const homeRes = await requestRaw('/');
    assert(!homeRes.headers['x-robots-tag'], `Prod / should not send X-Robots-Tag, got ${homeRes.headers['x-robots-tag']}`);

    const sitemapRes = await requestRaw('/sitemap.xml');
    console.log('\nProd /sitemap.xml status:', sitemapRes.status);
    console.log(sitemapRes.body.trim());
    assert(sitemapRes.status === 200, 'Prod /sitemap.xml must return 200');

    for (const staticPath of ['/', '/products', '/contact', '/newsletter', '/shipping-info', '/returns-exchanges', '/privacy', '/terms-of-service', '/cookie-policy']) {
      const expectedUrl = staticPath === '/' ? `${SITE_ORIGIN}/` : `${SITE_ORIGIN}${staticPath}`;
      assert(sitemapRes.body.includes(`<loc>${expectedUrl}</loc>`), `Sitemap missing ${expectedUrl}`);
    }
    assert(sitemapRes.body.includes(`<loc>${SITE_ORIGIN}/products/fashwash</loc>`), 'Sitemap missing active product fashwash');

    for (const excluded of ['/login', '/register', '/forgot-password', '/reset-password', '/cart', '/checkout', '/wishlist', '/profile', '/order-confirmation', '/admin']) {
      assert(!sitemapRes.body.includes(`<loc>${SITE_ORIGIN}${excluded}</loc>`), `Sitemap must exclude noindex route ${excluded}`);
    }

    // Test revalidation via P3 product cache tag ('products')
    const username = process.env.ADMIN_USERNAME;
    const password = process.env.ADMIN_PASSWORD;
    assert(username && password, 'ADMIN_USERNAME and ADMIN_PASSWORD required for revalidation test');

    const loginRes = await requestRaw('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    assert(loginRes.status === 200, `Admin login failed with ${loginRes.status}`);
    const setCookie = loginRes.headers['set-cookie']?.[0] ?? '';
    adminCookie = setCookie.split(';')[0];
    assert(adminCookie, 'Admin login did not return session cookie');

    const uniqueSuffix = Date.now();
    const productName = `Temp Sitemap Test ${uniqueSuffix}`;
    const expectedSlug = `temp-sitemap-test-${uniqueSuffix}`;

    const createRes = await requestRaw('/api/products', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        name: productName,
        brand: 'MIVESSORA',
        category: 'Beauty Bundles',
        description: 'Temporary product created to verify sitemap tag revalidation.',
        shortDesc: 'Temporary revalidation test product.',
        basePrice: 950,
        sku: `TMP-${uniqueSuffix}`,
        inventory: 5,
        selectedSizes: ['50ml'],
        isActive: true,
      }),
    });
    assert(createRes.status === 201, `Create product failed: ${createRes.status} ${createRes.body}`);
    const createJson = JSON.parse(createRes.body);
    createdProductId = createJson?.data?.product?.id;
    assert(createdProductId, 'Created product ID missing');
    console.log(`\nCreated temporary product ${expectedSlug} (id=${createdProductId}); verifying /sitemap.xml after revalidation...`);

    // Under Next.js 16 revalidateTag('products', 'max'), first request triggers SWR revalidation; poll briefly for updated sitemap
    let foundAfterCreate = false;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const checkRes = await requestRaw('/sitemap.xml');
      if (checkRes.body.includes(`<loc>${SITE_ORIGIN}/products/${expectedSlug}</loc>`)) {
        foundAfterCreate = true;
        console.log(`Found ${expectedSlug} in /sitemap.xml on attempt ${attempt + 1}`);
        break;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    assert(foundAfterCreate, `New product ${expectedSlug} did not appear in /sitemap.xml after revalidateTag('products', 'max')`);

    // Delete temporary product and verify removal on revalidation
    const delRes = await requestRaw(`/api/products/${createdProductId}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    assert(delRes.status === 200, `Delete product failed: ${delRes.status}`);
    createdProductId = null;

    let removedAfterDelete = false;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const checkRes = await requestRaw('/sitemap.xml');
      if (!checkRes.body.includes(`<loc>${SITE_ORIGIN}/products/${expectedSlug}</loc>`)) {
        removedAfterDelete = true;
        console.log(`Confirmed ${expectedSlug} removed from /sitemap.xml on attempt ${attempt + 1}`);
        break;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    assert(removedAfterDelete, `Deleted product ${expectedSlug} still in /sitemap.xml after delete revalidation`);

    console.log('\nALL ROBOTS + SITEMAP + REVALIDATION CHECKS PASSED.');
  } finally {
    if (createdProductId && adminCookie) {
      await requestRaw(`/api/products/${createdProductId}`, {
        method: 'DELETE',
        headers: { Cookie: adminCookie },
      }).catch(() => {});
    }
    await stopServer(server);
  }
}

async function main() {
  loadDotEnv();
  await testPreviewMode();
  await testProductionModeAndRevalidation();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
