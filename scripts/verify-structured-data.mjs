import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';

const PORT = 3016;
const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://mivessora-ecommerce.vercel.app').replace(/\/+$/, '');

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
            body: Buffer.concat(chunks).toString('utf8'),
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

function extractJsonLdScripts(html) {
  const matches = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  return matches.map((m) => m[1]);
}

function extractVisibleBreadcrumbNames(html) {
  const navMatch = html.match(/<nav[^>]*aria-label=["']Breadcrumb["'][^>]*>([\s\S]*?)<\/nav>/i);
  if (!navMatch) return [];
  const inner = navMatch[1];
  const liMatches = [...inner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
  return liMatches.map((m) => m[1].replace(/<svg[\s\S]*?<\/svg>/gi, '').replace(/<[^>]+>/g, '').trim()).filter(Boolean);
}

async function main() {
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });

  try {
    await waitForServer();

    // 1. Homepage: Organization + WebSite SearchAction
    const homeRes = await requestRaw('/');
    assert(homeRes.status === 200, `Home returned ${homeRes.status}`);
    const homeScripts = extractJsonLdScripts(homeRes.body);
    assert(homeScripts.length === 1, `Home must have exactly 1 JSON-LD script, found ${homeScripts.length}`);
    const homeJson = JSON.parse(homeScripts[0]);
    assert(homeJson['@context'] === 'https://schema.org', 'Home JSON-LD missing @context');
    assert(Array.isArray(homeJson['@graph']) && homeJson['@graph'].length === 2, 'Home @graph must have 2 entities');
    const org = homeJson['@graph'].find((n) => n['@type'] === 'Organization');
    const site = homeJson['@graph'].find((n) => n['@type'] === 'WebSite');
    assert(org && org.name === 'MIVESSORA' && org.logo?.url === `${SITE_ORIGIN}/images/logo.png`, 'Invalid Organization JSON-LD');
    assert(site && site.potentialAction?.target?.urlTemplate === `${SITE_ORIGIN}/search?q={search_term_string}`, 'Invalid WebSite SearchAction');
    console.log('HOME JSON-LD:', JSON.stringify(homeJson));

    // 2. /search?q=fashwash -> redirect to /products?q=fashwash
    const searchRes = await requestRaw('/search?q=fashwash');
    assert(searchRes.status === 307 || searchRes.status === 308, `/search expected redirect, got ${searchRes.status}`);
    assert(searchRes.headers.location === '/products?q=fashwash', `/search redirected to ${searchRes.headers.location}`);
    console.log(`/search?q=fashwash -> ${searchRes.status} ${searchRes.headers.location}`);

    // 3. /products and /products?category=Beauty+Bundles: BreadcrumbList matches visible breadcrumbs
    for (const listingPath of ['/products', '/products?category=Beauty+Bundles']) {
      const res = await requestRaw(listingPath);
      assert(res.status === 200, `${listingPath} returned ${res.status}`);
      const scripts = extractJsonLdScripts(res.body);
      assert(scripts.length === 1, `${listingPath} must have exactly 1 JSON-LD script, found ${scripts.length}`);
      const json = JSON.parse(scripts[0]);
      const bc = json['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
      assert(bc, `${listingPath} missing BreadcrumbList`);
      const visible = extractVisibleBreadcrumbNames(res.body);
      const schemaNames = bc.itemListElement.map((e) => e.name);
      assert(JSON.stringify(visible) === JSON.stringify(schemaNames), `${listingPath} visible breadcrumbs ${JSON.stringify(visible)} !== schema ${JSON.stringify(schemaNames)}`);
      console.log(`${listingPath} JSON-LD + visible breadcrumbs:`, JSON.stringify(schemaNames));
    }

    // 4. /products/fashwash: Product + Offer + shippingDetails + hasMerchantReturnPolicy + BreadcrumbList (0 reviews -> omitted)
    const prodRes = await requestRaw('/products/fashwash');
    assert(prodRes.status === 200, `/products/fashwash returned ${prodRes.status}`);
    const prodScripts = extractJsonLdScripts(prodRes.body);
    assert(prodScripts.length === 1, `/products/fashwash must have 1 JSON-LD script, found ${prodScripts.length}`);
    const prodJson = JSON.parse(prodScripts[0]);
    const prodNode = prodJson['@graph'].find((n) => n['@type'] === 'Product');
    const prodBc = prodJson['@graph'].find((n) => n['@type'] === 'BreadcrumbList');
    assert(prodNode, 'Missing Product node');
    assert(prodNode.name === 'FashWash', 'Product name mismatch');
    assert(Array.isArray(prodNode.image) && prodNode.image.length > 0 && prodNode.image.every((u) => u.startsWith('https://')), 'Product images must be absolute HTTPS URLs');
    assert(prodNode.sku === 'fw699-100ml', `Unexpected SKU: ${prodNode.sku}`);
    assert(prodNode.offers?.price === 600 && prodNode.offers?.priceCurrency === 'PKR', 'Product Offer price/currency mismatch');
    assert(prodNode.offers?.availability === 'https://schema.org/InStock', 'Product Offer availability mismatch');
    assert(prodNode.offers?.itemCondition === 'https://schema.org/NewCondition', 'Product Offer itemCondition mismatch');
    assert(prodNode.offers?.shippingDetails?.shippingRate?.value === 250, 'Shipping rate mismatch');
    assert(prodNode.offers?.hasMerchantReturnPolicy?.merchantReturnDays === 7, 'Return policy days mismatch');
    assert(!('aggregateRating' in prodNode) && !('review' in prodNode), 'Zero-review product must omit aggregateRating and review');
    assert(prodRes.body.includes('No customer reviews yet.'), 'Product page must show zero-review state matching schema');

    const prodVisibleBc = extractVisibleBreadcrumbNames(prodRes.body);
    const prodSchemaBc = prodBc.itemListElement.map((e) => e.name);
    assert(JSON.stringify(prodVisibleBc) === JSON.stringify(prodSchemaBc), `Product visible breadcrumbs ${JSON.stringify(prodVisibleBc)} !== schema ${JSON.stringify(prodSchemaBc)}`);
    console.log('/products/fashwash JSON-LD:', JSON.stringify(prodJson));

    // Confirm no FAQPage is emitted anywhere when no FAQ is visible
    assert(!homeRes.body.includes('FAQPage') && !prodRes.body.includes('FAQPage'), 'FAQPage must not be emitted without visible FAQ');

    console.log('\nALL STRUCTURED DATA LIVE CHECKS PASSED.');
  } finally {
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
