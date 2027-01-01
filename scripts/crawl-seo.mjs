import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import sharp from 'sharp';

const PORT = 3014;
const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://mivessora-ecommerce.vercel.app').replace(/\/+$/, '');

function decodeHtml(value) {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function extractAttr(tag, attrName) {
  const regex = new RegExp(`${attrName}=["']([^"']*)["']`, 'i');
  const match = tag.match(regex);
  return match ? decodeHtml(match[1]) : null;
}

function parseMetaTags(html) {
  const langMatch = html.match(/<html[^>]*\slang=["']([^"']+)["']/i);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const metaTags = html.match(/<meta\b[^>]*>/gi) ?? [];
  const linkTags = html.match(/<link\b[^>]*>/gi) ?? [];

  const metaByName = {};
  const metaByProperty = {};

  for (const tag of metaTags) {
    const name = extractAttr(tag, 'name');
    const property = extractAttr(tag, 'property');
    const content = extractAttr(tag, 'content');
    if (name && content !== null) metaByName[name.toLowerCase()] = content;
    if (property && content !== null) metaByProperty[property.toLowerCase()] = content;
  }

  let canonical = null;
  for (const tag of linkTags) {
    const rel = extractAttr(tag, 'rel');
    if (rel && rel.toLowerCase() === 'canonical') {
      canonical = extractAttr(tag, 'href');
      break;
    }
  }

  const ogType = metaByProperty['og:type'] ?? metaByName['og:type'] ?? null;

  return {
    lang: langMatch ? langMatch[1] : null,
    title: titleMatch ? decodeHtml(titleMatch[1].trim()) : null,
    description: metaByName.description ?? null,
    keywords: metaByName.keywords ?? null,
    canonical,
    robots: metaByName.robots ?? null,
    themeColor: metaByName['theme-color'] ?? null,
    ogTitle: metaByProperty['og:title'] ?? null,
    ogDescription: metaByProperty['og:description'] ?? null,
    ogUrl: metaByProperty['og:url'] ?? null,
    ogSiteName: metaByProperty['og:site_name'] ?? null,
    ogLocale: metaByProperty['og:locale'] ?? null,
    ogType,
    ogImage: metaByProperty['og:image'] ?? null,
    twitterCard: metaByName['twitter:card'] ?? null,
    twitterImage: metaByName['twitter:image'] ?? null,
    productPriceAmount: metaByName['product:price:amount'] ?? metaByProperty['product:price:amount'] ?? null,
    productPriceCurrency: metaByName['product:price:currency'] ?? metaByProperty['product:price:currency'] ?? null,
  };
}

function requestRaw(urlPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        path: urlPath,
        method: 'GET',
        headers,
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
      const res = await requestRaw('/robots.txt').catch(() => requestRaw('/'));
      if (res && res.status > 0) return;
    } catch {
      // Server not ready yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Timed out waiting for next start server.');
}

async function main() {
  const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
  const server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT), '-H', '127.0.0.1'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: process.env,
  });

  try {
    await waitForServer();

    const routes = [
      '/',
      '/products',
      '/products?sort=price-low',
      '/products?category=Beauty+Bundles',
      '/products?q=fashwash',
      '/products?search=fashwash',
      '/products/fashwash',
      '/contact',
      '/newsletter',
      '/privacy',
      '/terms-of-service',
      '/cookie-policy',
      '/shipping-info',
      '/returns-exchanges',
      '/login',
      '/register',
      '/forgot-password',
      '/reset-password',
      '/cart',
      '/checkout',
      '/wishlist',
      '/order-confirmation',
      '/admin/login',
    ];

    const failures = [];
    const distinctTitleOwners = new Map();
    const distinctDescOwners = new Map();

    console.log('=== SEO CRAWL REPORT ===');
    for (const route of routes) {
      const res = await requestRaw(route);
      const html = res.body.toString('utf8');
      const meta = parseMetaTags(html);

      console.log(
        JSON.stringify({
          route,
          status: res.status,
          title: meta.title,
          titleLen: meta.title?.length ?? 0,
          description: meta.description,
          descLen: meta.description?.length ?? 0,
          canonical: meta.canonical,
          robots: meta.robots,
          ogType: meta.ogType,
          ogImage: meta.ogImage,
          twitterCard: meta.twitterCard,
          themeColor: meta.themeColor,
          lang: meta.lang,
          ...(route.startsWith('/products/fashwash')
            ? {
                productPriceAmount: meta.productPriceAmount,
                productPriceCurrency: meta.productPriceCurrency,
              }
            : {}),
        }),
      );

      if (res.status !== 200) failures.push(`${route} returned HTTP ${res.status}`);
      if (!meta.title) failures.push(`${route} missing <title>`);
      if (!meta.description) failures.push(`${route} missing description`);
      if (meta.keywords) failures.push(`${route} still has meta keywords: ${meta.keywords}`);
      if (meta.lang !== 'en') failures.push(`${route} lang is ${meta.lang}`);
      if (!meta.themeColor) failures.push(`${route} missing theme-color`);
      if (!meta.ogImage) failures.push(`${route} missing og:image`);
      if (meta.ogImage?.startsWith('data:')) failures.push(`${route} has data URI og:image`);
      if (meta.twitterImage?.startsWith('data:')) failures.push(`${route} has data URI twitter:image`);

      // Skip query variants on /products when checking unique titles/descriptions against base /products
      const isProductsVariant = route.startsWith('/products?') && !route.includes('q=') && !route.includes('search=');
      if (!isProductsVariant && route !== '/products?search=fashwash') {
        if (meta.title) {
          if (distinctTitleOwners.has(meta.title)) {
            failures.push(`Duplicate title "${meta.title}" on ${route} and ${distinctTitleOwners.get(meta.title)}`);
          } else {
            distinctTitleOwners.set(meta.title, route);
          }
        }
        if (meta.description) {
          if (distinctDescOwners.has(meta.description)) {
            failures.push(`Duplicate description on ${route} and ${distinctDescOwners.get(meta.description)}`);
          } else {
            distinctDescOwners.set(meta.description, route);
          }
        }
      }
    }

    // Check prerendered /profile HTML (protected by proxy redirect for unauthenticated HTTP clients)
    const profileHtmlPath = path.join(process.cwd(), '.next', 'server', 'app', 'profile.html');
    const profileHtml = fs.readFileSync(profileHtmlPath, 'utf8');
    const profileMeta = parseMetaTags(profileHtml);
    console.log(
      JSON.stringify({
        route: '/profile (prerendered)',
        status: '307 unauth -> /login',
        title: profileMeta.title,
        titleLen: profileMeta.title?.length ?? 0,
        description: profileMeta.description,
        descLen: profileMeta.description?.length ?? 0,
        canonical: profileMeta.canonical,
        robots: profileMeta.robots,
        ogImage: profileMeta.ogImage,
      }),
    );
    if (!profileMeta.robots?.includes('noindex') || !profileMeta.robots?.includes('nofollow')) {
      failures.push(`/profile missing noindex, nofollow (${profileMeta.robots})`);
    }
    if (distinctTitleOwners.has(profileMeta.title)) {
      failures.push(`Duplicate title on /profile`);
    }

    // Check unknown product slug returns real 404
    const notFoundRes = await requestRaw('/products/unknown-slug-that-does-not-exist');
    console.log('404 check /products/unknown-slug-that-does-not-exist -> status:', notFoundRes.status);
    if (notFoundRes.status !== 404) {
      failures.push(`Unknown product slug returned ${notFoundRes.status} instead of 404`);
    }

    // Check trailing slash redirect
    const trailingRes = await requestRaw('/products/');
    console.log('Trailing slash check /products/ -> status:', trailingRes.status, 'location:', trailingRes.headers.location);
    if (trailingRes.status !== 308) {
      failures.push(`Trailing slash /products/ returned ${trailingRes.status} instead of 308`);
    }

    // Check host redirect (www -> canonical non-www or vice versa)
    const siteHost = new URL(SITE_ORIGIN).hostname;
    const altHost = siteHost.startsWith('www.') ? siteHost.slice(4) : `www.${siteHost}`;
    const hostRes = await requestRaw('/products', { Host: altHost });
    console.log(`Host redirect check (${altHost} -> ${siteHost}) -> status:`, hostRes.status, 'location:', hostRes.headers.location);
    if (hostRes.status !== 308 || hostRes.headers.location !== `${SITE_ORIGIN}/products`) {
      failures.push(`Host redirect failed: status=${hostRes.status}, location=${hostRes.headers.location}`);
    }

    // Check /opengraph-image returns 200 PNG 1200x630
    const ogRes = await requestRaw('/opengraph-image');
    const ogInfo = await sharp(ogRes.body).metadata();
    console.log('/opengraph-image -> status:', ogRes.status, 'type:', ogRes.headers['content-type'], 'size:', `${ogInfo.width}x${ogInfo.height}`);
    if (ogRes.status !== 200 || ogInfo.width !== 1200 || ogInfo.height !== 630) {
      failures.push(`/opengraph-image check failed: status=${ogRes.status}, size=${ogInfo.width}x${ogInfo.height}`);
    }

    if (failures.length > 0) {
      console.error('\nFAILURES:\n- ' + failures.join('\n- '));
      process.exitCode = 1;
    } else {
      console.log('\nALL SEO CHECKS PASSED.');
    }
  } finally {
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
