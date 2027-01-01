import { beforeAll, describe, expect, it } from 'vitest';
import {
  buildBreadcrumbListJsonLd,
  buildFaqJsonLd,
  buildHomeJsonLdGraph,
  buildListingJsonLdGraph,
  buildProductEntityJsonLd,
  buildProductJsonLdGraph,
  serializeJsonLd,
} from '@/lib/structured-data';

describe('JSON-LD structured data builders', () => {
  beforeAll(() => {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://mivessora-ecommerce.vercel.app';
  });

  it('escapes less-than characters in serializeJsonLd to prevent script breakout', () => {
    const payload = { name: 'Serum </script><script>alert(1)</script>' };
    const serialized = serializeJsonLd(payload);
    expect(serialized).not.toContain('<');
    expect(serialized).toContain('\\u003c/script>');
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it('builds homepage Organization + WebSite SearchAction graph using NEXT_PUBLIC_SITE_URL', () => {
    const graph = buildHomeJsonLdGraph() as {
      '@context': string;
      '@graph': Array<Record<string, unknown>>;
    };
    expect(graph['@context']).toBe('https://schema.org');
    expect(graph['@graph']).toHaveLength(2);
    expect(graph['@graph'][0]?.['@type']).toBe('Organization');
    expect(graph['@graph'][0]?.url).toBe('https://mivessora-ecommerce.vercel.app');
    expect(graph['@graph'][1]?.['@type']).toBe('WebSite');
  });

  it('emits real PKR pricing, honest stock status, and omits AggregateRating when 0 reviews', () => {
    const entity = buildProductEntityJsonLd({
      id: 'prod-1',
      name: 'FashWash',
      slug: 'fashwash',
      brand: 'MIVESSORA',
      category: 'Cleansers',
      base_price: 600,
      images: ['/images/fw.webp'],
      variants: [
        {
          id: 'v1',
          sku: 'FW-100',
          size: '100ml',
          price: 600,
          inventory_count: 8,
          is_available: true,
        },
      ],
      reviews: [],
    });

    expect(entity['@type']).toBe('Product');
    expect(entity.aggregateRating).toBeUndefined();
    const offer = entity.offers as Record<string, unknown>;
    expect(offer.priceCurrency).toBe('PKR');
    expect(offer.price).toBe(600);
    expect(String(offer.availability)).toContain('InStock');
  });

  it('uses ProductGroup for multi-variant products and attaches approved reviews accurately', () => {
    const entity = buildProductEntityJsonLd({
      id: 'prod-2',
      name: 'Hydra Serum',
      slug: 'hydra-serum',
      base_price: 2600,
      images: ['/images/serum.webp'],
      variants: [
        { id: 'v1', sku: 'S-30', size: '30ml', price: 2600, inventory_count: 5, is_available: true },
        { id: 'v2', sku: 'S-50', size: '50ml', price: 3200, inventory_count: 0, is_available: false },
      ],
      reviews: [
        { id: 'r1', rating: 5, title: 'Gentle', body: 'Works well', created_at: '2026-01-01T00:00:00Z' },
        { id: 'r2', rating: 4, title: 'Light', body: 'Absorbs fast', created_at: '2026-01-02T00:00:00Z' },
      ],
    });

    expect(entity['@type']).toBe('ProductGroup');
    expect((entity.aggregateRating as Record<string, unknown>)?.reviewCount).toBe(2);
    expect((entity.aggregateRating as Record<string, unknown>)?.ratingValue).toBe(4.5);

    const listing = buildListingJsonLdGraph([]);
    const breadcrumbs = buildBreadcrumbListJsonLd([{ name: 'Home', href: '/' }]);
    const prodGraph = buildProductJsonLdGraph(
      {
        id: 'prod-1',
        name: 'FashWash',
        slug: 'fashwash',
        base_price: 600,
        images: ['/images/fw.webp'],
        variants: [],
      },
      [{ name: 'Home', href: '/' }],
    );
    const faq = buildFaqJsonLd([{ question: 'Delivery?', answer: '3-5 business days.' }]);

    expect(listing['@context']).toBe('https://schema.org');
    expect(breadcrumbs['@type']).toBe('BreadcrumbList');
    expect(prodGraph['@context']).toBe('https://schema.org');
    expect(faq?.['@type']).toBe('FAQPage');
  });
});
