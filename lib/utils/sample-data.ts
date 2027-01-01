import { Product, ProductVariant } from '@/types';

export function getDeletedProductIds(): string[] {
  return [];
}

export function filterOutDeletedProducts<T extends { id?: string; slug?: string; name?: string }>(products: T[]): T[] {
  return products ?? [];
}

// Product cache has been permanently disabled.
export const getLocalStorageProducts = (): Product[] => [];

// Variants cache has been permanently disabled.
const getLocalStorageVariants = (): ProductVariant[] => [];

// No cached or hardcoded product data is exported.
export const sampleProducts: Product[] = [];

// No cached or hardcoded variant data is exported.
export const sampleVariants: ProductVariant[] = [];

/**
 * Fetch products only from the database.
 */
export async function fetchProductsFromDB(): Promise<Product[]> {
  try {
    const res = await fetch('/api/products');
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      return json.data;
    }
  } catch (error) {
    console.warn('fetchProductsFromDB: API fetch failed', error);
  }
  return [];
}

// Categories (Website Section Names)
export const categories = [
  'Beauty Bundles',
  'Best Sellers',
  'Featured Products',
  'New Arrivals',
];

// Brands
export const brands = [
  'MIVESSORA',
];

// Sizes (for beauty products - volumes/quantities)
export const sizes = ['0.5ml', '1ml', '5ml', '10ml', '15ml', '30ml', '50ml', '100ml', '150ml', '200ml'];
