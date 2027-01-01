import { z } from '@/lib/zod-csp';

export const SEARCH_MAX_QUERY_LENGTH = 80;

export const searchApiQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Search query is required')
    .max(SEARCH_MAX_QUERY_LENGTH, `Search query must be ${SEARCH_MAX_QUERY_LENGTH} characters or less`),
  limit: z.coerce.number().int().min(1).max(24).default(5),
  offset: z.coerce.number().int().min(0).max(1000).default(0),
  source: z.enum(['combobox', 'search_page']).default('combobox'),
});

export const searchPageParamsSchema = z.object({
  q: z.string().trim().max(SEARCH_MAX_QUERY_LENGTH).default(''),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export interface SearchProductImage {
  url: string;
  alt: string;
}

export interface SearchProductHit {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category?: string;
  base_price: number;
  compare_price?: number;
  image: SearchProductImage | null;
  rank: number;
}

export interface SearchResultPayload {
  items: SearchProductHit[];
  total: number;
  query: string;
  limit: number;
  offset: number;
  mode: 'rpc' | 'fallback';
}
