'use client';

import { useState, useEffect, useCallback } from 'react';
import { filterOutDeletedProducts } from '@/lib/utils/sample-data';

export interface HookProductImage {
  url: string;
  alt: string;
  width: number;
  height: number;
  blurDataUrl: string;
}

export interface HookProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand: string;
  base_price: number;
  compare_price?: number;
  is_active: boolean;
  category: string;
  image: HookProductImage | null;
  images?: HookProductImage[];
  created_at: string;
  updated_at: string;
}

let cachedProductsPromise: Promise<HookProduct[]> | null = null;
let cachedProductsData: HookProduct[] | null = null;
let cachedProductsAt = 0;
let lastProductsFetchFailed = false;
const PRODUCTS_CACHE_TTL = 5 * 60 * 1000;

async function fetchProductsFromApi(): Promise<{ items: HookProduct[]; ok: boolean }> {
  const res = await fetch('/api/products');
  if (!res.ok) {
    throw new Error(`Products request failed (${res.status})`);
  }
  const json: unknown = await res.json();
  if (
    typeof json === 'object' &&
    json !== null &&
    'success' in json &&
    (json as { success?: unknown }).success === true &&
    'data' in json &&
    Array.isArray((json as { data?: unknown }).data)
  ) {
    const filtered = filterOutDeletedProducts((json as { data: HookProduct[] }).data);
    return { items: filtered, ok: true };
  }
  throw new Error('Unexpected products response format');
}

export function fetchProductsOnce(forceRefresh = false): Promise<HookProduct[]> {
  if (!forceRefresh && cachedProductsData && Date.now() - cachedProductsAt < PRODUCTS_CACHE_TTL) {
    lastProductsFetchFailed = false;
    return Promise.resolve(cachedProductsData);
  }
  if (forceRefresh) {
    cachedProductsPromise = null;
  }
  if (!cachedProductsPromise) {
    lastProductsFetchFailed = false;
    cachedProductsPromise = fetchProductsFromApi()
      .then(({ items }) => {
        cachedProductsPromise = null;
        cachedProductsData = items;
        cachedProductsAt = Date.now();
        lastProductsFetchFailed = false;
        return items;
      })
      .catch((err) => {
        console.warn('Products API fetch failed:', err);
        cachedProductsPromise = null;
        lastProductsFetchFailed = true;
        return cachedProductsData || [];
      });
  }
  return cachedProductsPromise;
}

export function useProducts() {
  const [products, setProducts] = useState<HookProduct[]>(cachedProductsData || []);
  const [isLoading, setIsLoading] = useState<boolean>(!cachedProductsData);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((forceRefresh = false) => {
    setIsLoading(true);
    setError(null);
    return fetchProductsOnce(forceRefresh).then((data) => {
      setProducts(data);
      setIsLoading(false);
      if (lastProductsFetchFailed) {
        setError('Unable to refresh product details right now.');
      }
      return data;
    });
  }, []);

  useEffect(() => {
    let isMounted = true;
    fetchProductsOnce().then((data) => {
      if (!isMounted) return;
      setProducts(data);
      setIsLoading(false);
      if (lastProductsFetchFailed) {
        setError('Unable to refresh product details right now.');
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const retry = useCallback(() => {
    void load(true);
  }, [load]);

  return { products, isLoading, error, retry };
}
