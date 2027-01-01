import type { Metadata } from 'next';
import ProductsClient from '@/components/product/ProductsClient';
import JsonLd from '@/components/seo/JsonLd';
import { getPublicCatalogPage, type PublicCatalogPage } from '@/lib/supabase/db';
import { buildPageMetadata, INDEX_ROBOTS, NOINDEX_ROBOTS, trimMetaText } from '@/lib/seo';
import { buildListingJsonLdGraph, type BreadcrumbEntry } from '@/lib/structured-data';
import { reportError } from '@/lib/observability';
import { z } from 'zod';

const productSearchParamsSchema = z.object({
  q: z.string().trim().max(100).default(''),
  category: z.string().trim().max(120).default(''),
  sort: z.enum(['featured', 'newest', 'price-low', 'price-high', 'name']).default('featured'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  perPage: z.enum(['12', '24']).default('24').transform((value) => value === '12' ? 12 as const : 24 as const),
});

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseCatalogFilters(rawSearchParams: SearchParams) {
  const parsedParams = productSearchParamsSchema.safeParse({
    q: firstParam(rawSearchParams.q) ?? firstParam(rawSearchParams.search),
    category: firstParam(rawSearchParams.category),
    sort: firstParam(rawSearchParams.sort),
    page: firstParam(rawSearchParams.page),
    perPage: firstParam(rawSearchParams.perPage),
  });
  return parsedParams.success ? parsedParams.data : productSearchParamsSchema.parse({});
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}): Promise<Metadata> {
  const filters = parseCatalogFilters((await searchParams) ?? {});

  if (filters.q) {
    return buildPageMetadata({
      title: 'Search Skincare & Beauty Product Results',
      description:
        'Search results across MIVESSORA skincare and beauty listings in Pakistan. Filter by category, sort by PKR price, and review product details.',
      path: '/products',
      canonicalPath: '/products',
      robots: NOINDEX_ROBOTS,
      twitterCard: 'summary_large_image',
    });
  }

  if (filters.category) {
    return buildPageMetadata({
      title: trimMetaText(`${filters.category} — Skincare & Beauty`, 48),
      description: trimMetaText(
        `Browse ${filters.category} products at MIVESSORA Pakistan. Compare PKR prices, sizes, and verified product details before placing your order online.`,
        160,
      ),
      path: '/products',
      canonicalPath: '/products',
      robots: INDEX_ROBOTS,
      twitterCard: 'summary_large_image',
    });
  }

  return buildPageMetadata({
    title: 'Shop Organic Skincare & Beauty Products',
    description:
      'Browse all MIVESSORA skincare and beauty products available in Pakistan. Compare PKR prices, sizes, and product details before ordering online.',
    path: '/products',
    canonicalPath: '/products',
    robots: INDEX_ROBOTS,
    twitterCard: 'summary_large_image',
  });
}

export default async function ProductsPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const filters = parseCatalogFilters((await searchParams) ?? {});

  let catalog: PublicCatalogPage;
  let loadError = false;
  try {
    catalog = await getPublicCatalogPage({
      search: filters.q,
      category: filters.category,
      sort: filters.sort,
      page: filters.page,
      pageSize: filters.perPage,
    });
  } catch (error) {
    loadError = true;
    reportError(error, { route: '/products', source: 'products-catalog-fetch' });
    catalog = {
      items: [],
      categories: [],
      total: 0,
      page: filters.page,
      pageSize: filters.perPage,
      totalPages: 1,
    };
  }

  const breadcrumbs: BreadcrumbEntry[] = [
    { name: 'Home', href: '/' },
    { name: 'All Products', href: '/products' },
    ...(filters.category
      ? [{ name: filters.category, href: `/products?category=${encodeURIComponent(filters.category)}` }]
      : []),
  ];

  return (
    <>
      <JsonLd data={buildListingJsonLdGraph(breadcrumbs)} />
      <ProductsClient
        {...catalog}
        breadcrumbs={breadcrumbs}
        query={filters.q}
        selectedCategory={filters.category}
        sort={filters.sort}
        loadError={loadError}
      />
    </>
  );
}
