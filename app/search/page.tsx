import type { Metadata } from 'next';
import SearchResultsClient from '@/components/search/SearchResultsClient';
import { getPublicCatalogPage, type PublicCatalogProduct } from '@/lib/supabase/db';
import { searchPageParamsSchema } from '@/lib/search-contract';
import { logZeroResultSearch, searchStorefrontProducts } from '@/lib/search';
import { buildPageMetadata, NOINDEX_ROBOTS, trimMetaText } from '@/lib/seo';
import type { BreadcrumbEntry } from '@/lib/structured-data';

type SearchParams = Record<string, string | string[] | undefined>;

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}): Promise<Metadata> {
  const raw = (await searchParams) ?? {};
  const parsed = searchPageParamsSchema.safeParse({
    q: firstParam(raw.q) ?? firstParam(raw.search),
    page: firstParam(raw.page),
  });
  const q = parsed.success ? parsed.data.q : '';

  return buildPageMetadata({
    title: q
      ? trimMetaText(`Search: ${q}`, 55)
      : 'Search Skincare & Beauty Products',
    description:
      'Search MIVESSORA skincare and beauty products in Pakistan by product name, brand, or category.',
    path: '/search',
    canonicalPath: '/products',
    robots: NOINDEX_ROBOTS,
  });
}

const SEARCH_PAGE_SIZE = 24;

export default async function SearchPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const raw = (await searchParams) ?? {};
  const parsed = searchPageParamsSchema.safeParse({
    q: firstParam(raw.q) ?? firstParam(raw.search),
    page: firstParam(raw.page),
  });
  const { q, page } = parsed.success ? parsed.data : searchPageParamsSchema.parse({});
  const offset = (page - 1) * SEARCH_PAGE_SIZE;

  let items: Awaited<ReturnType<typeof searchStorefrontProducts>>['items'] = [];
  let total = 0;
  let loadError = false;

  if (q) {
    try {
      const res = await searchStorefrontProducts(q, SEARCH_PAGE_SIZE, offset);
      items = res.items;
      total = res.total;
      if (total === 0) {
        void logZeroResultSearch({ query: q, source: 'search_page' });
      }
    } catch (error) {
      loadError = true;
      console.error(
        '[SearchPage]',
        error instanceof Error ? error.message : 'Unknown search error',
      );
    }
  }

  let categories: string[] = [];
  let popularProducts: PublicCatalogProduct[] = [];
  if (!q || total === 0) {
    try {
      const catalogMeta = await getPublicCatalogPage({
        search: '',
        category: '',
        sort: 'featured',
        page: 1,
        pageSize: 12,
      });
      categories = catalogMeta.categories;
      popularProducts = catalogMeta.items.slice(0, 4);
    } catch {
      categories = [];
      popularProducts = [];
    }
  }

  const breadcrumbs: BreadcrumbEntry[] = [
    { name: 'Home', href: '/' },
    { name: 'Search', href: '/search' },
  ];

  return (
    <SearchResultsClient
      query={q}
      items={items}
      total={total}
      page={page}
      pageSize={SEARCH_PAGE_SIZE}
      categories={categories}
      popularProducts={popularProducts}
      breadcrumbs={breadcrumbs}
      loadError={loadError}
    />
  );
}
