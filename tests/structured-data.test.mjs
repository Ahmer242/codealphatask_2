import assert from 'node:assert/strict';
import module from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

// Ensure NEXT_PUBLIC_SITE_URL is set before importing site-url / structured-data helpers.
process.env.NEXT_PUBLIC_SITE_URL = 'https://mivessora-ecommerce.vercel.app';

// Resolve `@/*` tsconfig paths and `.ts` extensionless imports for native Node 24 TypeScript execution.
const rootDir = process.cwd();
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const targetBase = path.join(rootDir, specifier.slice(2));
      for (const candidate of [`${targetBase}.ts`, `${targetBase}.tsx`, path.join(targetBase, 'index.ts')]) {
        try {
          return nextResolve(pathToFileURL(candidate).href, context);
        } catch {
          // Try next extension
        }
      }
    }
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      if (!path.extname(specifier) && context.parentURL?.startsWith('file:')) {
        const parentDir = path.dirname(new URL(context.parentURL).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
        const targetBase = path.resolve(parentDir, specifier);
        for (const candidate of [`${targetBase}.ts`, `${targetBase}.tsx`, path.join(targetBase, 'index.ts')]) {
          try {
            return nextResolve(pathToFileURL(candidate).href, context);
          } catch {
            // Try next extension
          }
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const {
  serializeJsonLd,
  buildHomeJsonLdGraph,
  buildListingJsonLdGraph,
  buildProductEntityJsonLd,
  buildProductJsonLdGraph,
  buildBreadcrumbListJsonLd,
  buildFaqJsonLd,
} = await import('../lib/structured-data.ts');

test('serializeJsonLd escapes less-than characters to prevent script breakout', () => {
  const payload = {
    name: 'Test </script><script>alert(1)</script>',
  };
  const serialized = serializeJsonLd(payload);
  assert.equal(serialized.includes('<'), false);
  assert.equal(serialized.includes('\\u003c/script>'), true);
  assert.deepEqual(JSON.parse(serialized), payload);
});

test('buildHomeJsonLdGraph builds one graph with Organization and WebSite SearchAction', () => {
  const graph = buildHomeJsonLdGraph();
  assert.equal(graph['@context'], 'https://schema.org');
  assert.equal(graph['@graph'].length, 2);

  const org = graph['@graph'][0];
  assert.equal(org['@type'], 'Organization');
  assert.equal(org.name, 'MIVESSORA');
  assert.equal(org.url, 'https://mivessora-ecommerce.vercel.app');
  assert.equal(org.logo.url, 'https://mivessora-ecommerce.vercel.app/images/logo.png');
  assert.equal(Array.isArray(org.sameAs), true);
  assert.equal(org.sameAs.length, 2);
  assert.equal(org.contactPoint.email, 'mivessora@gmail.com');

  const website = graph['@graph'][1];
  assert.equal(website['@type'], 'WebSite');
  assert.equal(website.potentialAction['@type'], 'SearchAction');
  assert.equal(
    website.potentialAction.target.urlTemplate,
    'https://mivessora-ecommerce.vercel.app/search?q={search_term_string}',
  );
  assert.equal(website.potentialAction['query-input'], 'required name=search_term_string');
});

test('buildProductEntityJsonLd emits Product with real inventory, PKR offer, shipping, returns, and omits ratings when zero reviews', () => {
  const entity = buildProductEntityJsonLd({
    id: 'prod-1',
    name: 'FashWash',
    slug: 'fashwash',
    brand: 'MIVESSORA',
    category: 'Beauty Bundles',
    base_price: 600,
    short_desc: 'Gentle cleanser.',
    images: [],
    variants: [
      {
        id: 'var-1',
        sku: 'fw699-100ml',
        size: '100ml',
        price: 600,
        inventory_count: 100,
        is_available: true,
      },
    ],
    reviews: [],
  });

  assert.equal(entity['@type'], 'Product');
  assert.equal(entity.sku, 'fw699-100ml');
  assert.deepEqual(entity.image, ['https://mivessora-ecommerce.vercel.app/opengraph-image']);
  assert.equal(entity.brand.name, 'MIVESSORA');

  const offer = entity.offers;
  assert.equal(offer['@type'], 'Offer');
  assert.equal(offer.price, 600);
  assert.equal(offer.priceCurrency, 'PKR');
  assert.equal(offer.itemCondition, 'https://schema.org/NewCondition');
  assert.equal(offer.availability, 'https://schema.org/InStock');
  assert.equal(offer.shippingDetails.shippingRate.value, 250);
  assert.equal(offer.shippingDetails.shippingRate.currency, 'PKR');
  assert.equal(offer.shippingDetails.shippingDestination.addressCountry, 'PK');
  assert.equal(offer.hasMerchantReturnPolicy.merchantReturnDays, 7);
  assert.equal(offer.hasMerchantReturnPolicy.applicableCountry, 'PK');

  assert.equal('aggregateRating' in entity, false);
  assert.equal('review' in entity, false);
});

test('buildProductEntityJsonLd marks OutOfStock and free shipping threshold accurately', () => {
  const entity = buildProductEntityJsonLd({
    id: 'prod-2',
    name: 'Barrier Cream',
    slug: 'barrier-cream',
    brand: 'MIVESSORA',
    base_price: 2800,
    images: ['https://bwklrguxjgxcbeclczpm.supabase.co/storage/v1/object/public/product-images/products/a/b.webp'],
    variants: [
      {
        id: 'var-2',
        sku: 'bc-50ml',
        size: '50ml',
        price: 2800,
        inventory_count: 0,
        is_available: true,
      },
    ],
    reviews: [],
  });

  assert.equal(entity.offers.availability, 'https://schema.org/OutOfStock');
  assert.equal(entity.offers.shippingDetails.shippingRate.value, 0);
});

test('buildProductEntityJsonLd uses ProductGroup for multi-variant products and includes approved reviews matching count', () => {
  const entity = buildProductEntityJsonLd({
    id: 'prod-3',
    name: 'Hydrating Serum',
    slug: 'hydrating-serum',
    brand: 'MIVESSORA',
    base_price: 1800,
    images: ['https://bwklrguxjgxcbeclczpm.supabase.co/storage/v1/object/public/product-images/products/a/b.webp'],
    variants: [
      { id: 'v1', sku: 'hs-30', size: '30ml', price: 1800, inventory_count: 10, is_available: true },
      { id: 'v2', sku: 'hs-50', size: '50ml', price: 2700, inventory_count: 0, is_available: true },
    ],
    reviews: [
      {
        id: 'r1',
        rating: 5,
        title: 'Clean texture',
        body: 'Absorbs well.',
        created_at: '2026-12-01T10:00:00.000Z',
        authorName: 'Ayesha',
      },
      {
        id: 'r2',
        rating: 4,
        body: 'Good hydration.',
        created_at: '2026-12-02T10:00:00.000Z',
        authorName: 'Sana',
      },
    ],
  });

  assert.equal(entity['@type'], 'ProductGroup');
  assert.deepEqual(entity.variesBy, ['https://schema.org/size']);
  assert.equal(entity.hasVariant.length, 2);
  assert.equal(entity.hasVariant[0].offers.availability, 'https://schema.org/InStock');
  assert.equal(entity.hasVariant[0].offers.shippingDetails.shippingRate.value, 250);
  assert.equal(entity.hasVariant[1].offers.availability, 'https://schema.org/OutOfStock');
  assert.equal(entity.hasVariant[1].offers.shippingDetails.shippingRate.value, 0);

  assert.equal(entity.aggregateRating.ratingValue, 4.5);
  assert.equal(entity.aggregateRating.reviewCount, 2);
  assert.equal(entity.review.length, 2);
});

test('buildBreadcrumbListJsonLd, buildListingJsonLdGraph, buildProductJsonLdGraph, and buildFaqJsonLd produce valid Schema.org graphs', () => {
  const breadcrumbs = [
    { name: 'Home', href: '/' },
    { name: 'All Products', href: '/products' },
    { name: 'FashWash', href: '/products/fashwash' },
  ];

  const list = buildBreadcrumbListJsonLd(breadcrumbs);
  assert.equal(list['@type'], 'BreadcrumbList');
  assert.equal(list.itemListElement.length, 3);
  assert.equal(list.itemListElement[0].position, 1);
  assert.equal(list.itemListElement[2].item, 'https://mivessora-ecommerce.vercel.app/products/fashwash');

  const listingGraph = buildListingJsonLdGraph(breadcrumbs.slice(0, 2));
  assert.equal(listingGraph['@graph'].length, 1);
  assert.equal(listingGraph['@graph'][0]['@type'], 'BreadcrumbList');

  const productGraph = buildProductJsonLdGraph(
    {
      id: 'p1',
      name: 'FashWash',
      slug: 'fashwash',
      base_price: 600,
      images: [],
      variants: [],
      reviews: [],
    },
    breadcrumbs,
  );
  assert.equal(productGraph['@graph'].length, 2);
  assert.equal(productGraph['@graph'][0]['@type'], 'Product');
  assert.equal(productGraph['@graph'][1]['@type'], 'BreadcrumbList');

  assert.equal(buildFaqJsonLd([]), null);
  const faq = buildFaqJsonLd([{ question: 'Is COD available?', answer: 'Yes, Cash on Delivery is available.' }]);
  assert.equal(faq['@type'], 'FAQPage');
  assert.equal(faq.mainEntity.length, 1);
});
