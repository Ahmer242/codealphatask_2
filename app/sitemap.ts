import type { MetadataRoute } from 'next';
import { absoluteSiteUrl } from '@/lib/site-url';
import { getSitemapData } from '@/lib/supabase/db';

export const revalidate = 300;

const SITEMAP_URL_LIMIT = 50_000;

const STATIC_SITEMAP_ROUTES: Array<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
  priority: number;
}> = [
  { path: '/', changeFrequency: 'daily', priority: 1.0 },
  { path: '/products', changeFrequency: 'daily', priority: 0.9 },
  { path: '/contact', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/newsletter', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/shipping-info', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/returns-exchanges', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/privacy', changeFrequency: 'yearly', priority: 0.4 },
  { path: '/terms-of-service', changeFrequency: 'yearly', priority: 0.4 },
  { path: '/cookie-policy', changeFrequency: 'yearly', priority: 0.4 },
];

function toValidDate(value: string | null | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let products: Array<{ slug: string; updated_at: string | null }> = [];
  let categories: Array<{ slug: string; name: string; created_at: string | null }> = [];

  try {
    const data = await getSitemapData();
    products = data.products;
    categories = data.categories;
  } catch (error) {
    console.error(
      '[sitemap] Unable to load active catalog URLs:',
      error instanceof Error ? error.message : 'Unknown error',
    );
  }

  const latestCatalogTimestamp = [...products.map((p) => p.updated_at), ...categories.map((c) => c.created_at)]
    .map((timestamp) => toValidDate(timestamp)?.getTime() ?? 0)
    .reduce((max, current) => Math.max(max, current), 0);
  const catalogLastModified = latestCatalogTimestamp > 0 ? new Date(latestCatalogTimestamp) : undefined;

  const staticEntries: MetadataRoute.Sitemap = STATIC_SITEMAP_ROUTES.map((route) => ({
    url: absoluteSiteUrl(route.path),
    ...(route.path === '/' || route.path === '/products'
      ? catalogLastModified
        ? { lastModified: catalogLastModified }
        : {}
      : {}),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));

  const productEntries: MetadataRoute.Sitemap = products.map((product) => {
    const lastModified = toValidDate(product.updated_at);
    return {
      url: absoluteSiteUrl(`/products/${encodeURIComponent(product.slug)}`),
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: 'weekly',
      priority: 0.8,
    };
  });

  const combined = [...staticEntries, ...productEntries];
  if (combined.length > SITEMAP_URL_LIMIT) {
    console.warn(
      `[sitemap] Total URLs (${combined.length}) exceed ${SITEMAP_URL_LIMIT}; switch to generateSitemaps() to split sitemaps.`,
    );
    return combined.slice(0, SITEMAP_URL_LIMIT);
  }

  return combined;
}
