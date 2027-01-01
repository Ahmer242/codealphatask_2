import 'server-only';

import { createHash } from 'node:crypto';
import { unstable_cache } from 'next/cache';
import { z } from 'zod';
import { getAnonSupabase, getServiceSupabase } from '@/lib/supabase/server';
import { getPublicProducts } from '@/lib/supabase/db';
import { getProductImagePublicUrl, sanitizeProductImageUrl } from '@/lib/supabase/product-images';
import { SEARCH_MAX_QUERY_LENGTH, type SearchProductHit, type SearchResultPayload } from '@/lib/search-contract';

const searchRpcRowSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  brand: z.string(),
  category: z.string().nullable().optional(),
  base_price: z.union([z.number(), z.string()]),
  compare_price: z.union([z.number(), z.string()]).nullable().optional(),
  primary_image_path: z.string().nullable().optional(),
  primary_image_alt: z.string().nullable().optional(),
  rank: z.union([z.number(), z.string()]).nullable().optional(),
  total_count: z.union([z.number(), z.string()]).nullable().optional(),
});

const memoryRateLimits = new Map<string, { windowStartedAt: number; count: number }>();
const SEARCH_RATE_WINDOW_MS = 60_000;
const SEARCH_RATE_MAX_REQUESTS = 60;

function normalizeSearchQuery(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX_QUERY_LENGTH);
}

function compactText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

function buildTrigrams(text: string): Set<string> {
  const normalized = `  ${text.toLowerCase().trim()} `;
  const set = new Set<string>();
  for (let i = 0; i <= normalized.length - 3; i++) {
    set.add(normalized.slice(i, i + 3));
  }
  return set;
}

function trigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  const setA = buildTrigrams(a);
  const setB = buildTrigrams(b);
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const tri of setA) {
    if (setB.has(tri)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function resolveSearchImage(
  pathOrUrl: string | null | undefined,
  alt: string | null | undefined,
  productName: string,
): { url: string; alt: string } | null {
  if (!pathOrUrl) return null;
  try {
    const safeUrl = sanitizeProductImageUrl(pathOrUrl) ?? getProductImagePublicUrl(pathOrUrl);
    return {
      url: safeUrl,
      alt: alt?.trim() || productName,
    };
  } catch {
    return null;
  }
}

function isMissingRpcError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42883' ||
    error.code === 'PGRST202' ||
    Boolean(error.message?.includes('Could not find the function'))
  );
}

async function runFallbackCatalogSearch(
  query: string,
  limit: number,
  offset: number,
): Promise<SearchResultPayload> {
  const products = await getPublicProducts();
  const qLower = query.toLowerCase();
  const qCompact = compactText(query);
  const tokens = qLower.split(/\s+/).filter(Boolean);

  const scored: SearchProductHit[] = [];

  for (const product of products) {
    const nameLower = product.name.toLowerCase();
    const nameCompact = compactText(product.name);
    const brandLower = (product.brand || '').toLowerCase();
    const categoryLower = (product.category || '').toLowerCase();

    let tokenScore = 0;
    const allTokensInName = tokens.length > 0 && tokens.every((t) => nameLower.includes(t));
    const allTokensInFields =
      tokens.length > 0 &&
      tokens.every(
        (t) => nameLower.includes(t) || brandLower.includes(t) || categoryLower.includes(t),
      );

    if (nameLower === qLower || nameCompact === qCompact) tokenScore += 3;
    else if (allTokensInName) tokenScore += 2;
    else if (allTokensInFields) tokenScore += 1.2;
    else {
      for (const token of tokens) {
        if (nameLower.includes(token)) tokenScore += 0.7;
        else if (brandLower.includes(token) || categoryLower.includes(token)) tokenScore += 0.4;
      }
    }

    const nameSim = trigramSimilarity(nameLower, qLower);
    const compactSim = trigramSimilarity(nameCompact, qCompact);
    const bestSim = Math.max(nameSim, compactSim);
    const matches =
      tokenScore > 0 ||
      nameSim >= 0.25 ||
      compactSim >= 0.28 ||
      nameLower.includes(qLower) ||
      nameCompact.includes(qCompact);

    if (!matches) continue;

    scored.push({
      id: product.id,
      name: product.name,
      slug: product.slug,
      brand: product.brand,
      category: product.category ?? undefined,
      base_price: Number(product.base_price),
      compare_price: product.compare_price === undefined ? undefined : Number(product.compare_price),
      image: product.image ? { url: product.image.url, alt: product.image.alt || product.name } : null,
      rank: Number((tokenScore + bestSim).toFixed(4)),
    });
  }

  scored.sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name));

  return {
    items: scored.slice(offset, offset + limit),
    total: scored.length,
    query,
    limit,
    offset,
    mode: 'fallback',
  };
}

async function executeSearchUncached(
  query: string,
  limit: number,
  offset: number,
): Promise<SearchResultPayload> {
  const cleanQuery = normalizeSearchQuery(query);
  if (!cleanQuery) {
    return { items: [], total: 0, query: '', limit, offset, mode: 'rpc' };
  }

  const supabase = getAnonSupabase();
  const { data, error } = await supabase.rpc('search_products', {
    q: cleanQuery,
    limit,
    offset,
  });

  if (error) {
    if (isMissingRpcError(error)) {
      return runFallbackCatalogSearch(cleanQuery, limit, offset);
    }
    throw new Error(`Search query failed: ${error.message}`);
  }

  const rows = z.array(searchRpcRowSchema).parse(data ?? []);
  const total = rows.length > 0 && rows[0].total_count !== undefined && rows[0].total_count !== null
    ? Number(rows[0].total_count)
    : rows.length;

  const items: SearchProductHit[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    brand: row.brand,
    category: row.category ?? undefined,
    base_price: Number(row.base_price),
    compare_price:
      row.compare_price === null || row.compare_price === undefined
        ? undefined
        : Number(row.compare_price),
    image: resolveSearchImage(row.primary_image_path, row.primary_image_alt, row.name),
    rank: Number(row.rank ?? 0),
  }));

  return {
    items,
    total,
    query: cleanQuery,
    limit,
    offset,
    mode: 'rpc',
  };
}

/**
 * Cached storefront product search (popular queries cached for 60s, invalidated with 'products' / 'search' tags).
 */
export async function searchStorefrontProducts(
  rawQuery: string,
  limit: number = 5,
  offset: number = 0,
): Promise<SearchResultPayload> {
  const cleanQuery = normalizeSearchQuery(rawQuery);
  if (!cleanQuery) {
    return { items: [], total: 0, query: '', limit, offset, mode: 'rpc' };
  }

  const normalizedCacheKey = `${cleanQuery.toLowerCase()}|${limit}|${offset}`;
  const getCached = unstable_cache(
    () => executeSearchUncached(cleanQuery, limit, offset),
    ['storefront-search', normalizedCacheKey],
    { revalidate: 60, tags: ['products', 'search'] },
  );

  return getCached();
}

export async function checkSearchRateLimit(request: Request): Promise<boolean> {
  const forwardedFor =
    request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for');
  const ipAddress =
    request.headers.get('x-real-ip') || forwardedFor?.split(',')[0]?.trim() || 'unknown';
  const hashSecret =
    process.env.SEARCH_RATE_LIMIT_SECRET ||
    process.env.ORDER_RATE_LIMIT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  const ipHash = createHash('sha256').update(`${ipAddress}:${hashSecret}`).digest('hex');

  const now = Date.now();
  if (memoryRateLimits.size > 500) {
    for (const [key, entry] of memoryRateLimits.entries()) {
      if (now - entry.windowStartedAt > SEARCH_RATE_WINDOW_MS) {
        memoryRateLimits.delete(key);
      }
    }
  }

  let existing = memoryRateLimits.get(ipHash);
  if (!existing || now - existing.windowStartedAt >= SEARCH_RATE_WINDOW_MS) {
    existing = { windowStartedAt: now, count: 1 };
    memoryRateLimits.set(ipHash, existing);
  } else {
    existing.count += 1;
  }

  if (existing.count > SEARCH_RATE_MAX_REQUESTS) {
    return false;
  }

  // Keep normal typing / cached search queries sub-10ms by enforcing the distributed
  // Supabase limiter only when traffic exceeds normal burst volume (>25 req / 60s).
  if (existing.count <= 25) {
    return true;
  }

  try {
    const supabase = getServiceSupabase();
    const { data, error } = await supabase.rpc('consume_search_rate_limit', {
      p_ip_hash: ipHash,
      p_window_seconds: Math.floor(SEARCH_RATE_WINDOW_MS / 1000),
      p_max_requests: SEARCH_RATE_MAX_REQUESTS,
    });

    if (!error) {
      return data === true;
    }

    if (!isMissingRpcError(error)) {
      console.warn('[search] rate-limit RPC error, falling back to memory:', error.message);
    }
  } catch (err) {
    console.warn(
      '[search] rate-limit check failed, using memory fallback:',
      err instanceof Error ? err.message : 'Unknown error',
    );
  }

  return existing.count <= SEARCH_RATE_MAX_REQUESTS;
}

export async function logZeroResultSearch(params: {
  query: string;
  source: 'combobox' | 'search_page';
}): Promise<void> {
  const cleanQuery = normalizeSearchQuery(params.query);
  if (!cleanQuery) return;
  const normalizedQuery = cleanQuery.toLowerCase();

  try {
    const supabase = getServiceSupabase();
    const { error } = await supabase.from('search_analytics').insert({
      query_text: cleanQuery,
      normalized_query: normalizedQuery,
      result_count: 0,
      source: params.source,
    });

    if (error) {
      console.info(
        '[analytics:zero-result-search]',
        JSON.stringify({
          normalizedQuery,
          source: params.source,
          persisted: false,
          reason: error.code || error.message,
        }),
      );
    }
  } catch (err) {
    console.info(
      '[analytics:zero-result-search]',
      JSON.stringify({
        normalizedQuery,
        source: params.source,
        persisted: false,
        reason: err instanceof Error ? err.message : 'Unknown error',
      }),
    );
  }
}
