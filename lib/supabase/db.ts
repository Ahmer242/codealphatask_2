/**
 * lib/supabase/db.ts
 * -----------------------------------------------
 * All database helper functions for MIVESSORA.
 * Used by API routes (server-side only).
 * -----------------------------------------------
 */

import { getAnonSupabase, getServiceSupabase } from './server';
import { unstable_cache } from 'next/cache';
import { z } from 'zod';
import {
  mapProductImageRows,
  PRODUCT_IMAGE_SELECT,
  toPrimaryProductImage,
} from './product-images';

// ============================================================
// PRODUCTS
// ============================================================

function getPublicProductDescription(slug: string, description: string): string {
  if (slug.toLowerCase() === 'fashwash' && description.trim().toLowerCase() === 'sadadad') {
    return 'DRAFT — [OWNER TO VERIFY: product description and all claims before publication.]';
  }
  return description;
}

/**
 * Fetch all active products with their images (for storefront)
 */
export async function getProducts() {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('products')
    .select(`
      *,
      images:product_images(${PRODUCT_IMAGE_SELECT})
    `)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((product) => {
    const { rating, reviews_count, ...productWithoutRatings } = product;
    void rating;
    void reviews_count;
    return {
      ...productWithoutRatings,
      description: getPublicProductDescription(product.slug, product.description),
      images: mapProductImageRows(product.images, product.name),
    };
  });
}

/** Fetch the small product payload rendered on the storefront homepage. */
async function getHomepageProductsFromDb() {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('products')
    .select(`
      id,
      name,
      slug,
      category,
      base_price,
      compare_price,
      is_active,
      created_at,
      images:product_images(${PRODUCT_IMAGE_SELECT})
    `)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((product) => {
    const images = mapProductImageRows(product.images, product.name);
    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      category: product.category,
      base_price: product.base_price,
      compare_price: product.compare_price,
      is_active: product.is_active,
      created_at: product.created_at,
      image: toPrimaryProductImage(images),
    };
  });
}

const getCachedHomepageProducts = unstable_cache(
  getHomepageProductsFromDb,
  ['homepage-products'],
  { revalidate: 300, tags: ['products'] }
);

export async function getHomepageProducts() {
  return getCachedHomepageProducts();
}

/**
 * Fetch a single product by slug with images + variants
 */
async function getProductBySlugFromDb(slug: string) {
  const supabase = getAnonSupabase();
  
  // 1. Try fetching by slug first
  let { data, error } = await supabase
    .from('products')
    .select(`
      *,
      images:product_images(${PRODUCT_IMAGE_SELECT}),
      variants:product_variants(*)
    `)
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  // 2. If no product matches slug, fallback to querying by product ID (in case UUID was passed as slug)
  if (!data && !error) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug);
    if (isUuid) {
      const { data: dataById, error: idError } = await supabase
        .from('products')
        .select(`
          *,
          images:product_images(${PRODUCT_IMAGE_SELECT}),
          variants:product_variants(*)
        `)
        .eq('id', slug)
        .eq('is_active', true)
        .maybeSingle();

      if (dataById) {
        data = dataById;
      }
      if (idError) {
        error = idError;
      }
    }
  }

  if (error) {
    console.error('[getProductBySlug] Supabase error for slug:', slug, {
      code: error.code,
      message: error.message,
      details: error.details,
    });
    return null;
  }

  if (!data) {
    console.warn('[getProductBySlug] no product found for slug', { slug });
    return null;
  }

  const { rating, reviews_count, ...productWithoutRatings } = data;
  void rating;
  void reviews_count;

  console.log('[getProductBySlug] found product', { slug, id: data.id, name: data.name });

  return {
    ...productWithoutRatings,
    description: getPublicProductDescription(data.slug, data.description),
    images: mapProductImageRows(data.images, data.name),
  };
}

export async function getProductBySlug(slug: string) {
  const getCachedProduct = unstable_cache(
    () => getProductBySlugFromDb(slug),
    ['product-by-slug', slug],
    { revalidate: 300, tags: ['products', `product:${slug}`] },
  );

  return getCachedProduct();
}

/**
 * Fetch ALL products for admin (including inactive)
 */
export async function getAdminProducts() {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('products')
    .select(`
      *,
      images:product_images(${PRODUCT_IMAGE_SELECT}),
      variants:product_variants(*)
    `)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((product) => {
    const { rating, reviews_count, ...productWithoutRatings } = product;
    void rating;
    void reviews_count;
    return {
      ...productWithoutRatings,
      description: getPublicProductDescription(product.slug, product.description),
      images: mapProductImageRows(product.images, product.name),
    };
  });
}

/**
 * Fetch active products for public storefront without the full description.
 * Variant stock is included because product cards support quick add.
 */
async function getPublicProductsFromDb() {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('products')
    .select(`
      id,
      name,
      slug,
      brand,
      category,
      base_price,
      compare_price,
      is_active,
      created_at,
      updated_at,
      images:product_images(${PRODUCT_IMAGE_SELECT})
    `)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .order('id', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((product) => {
    const images = mapProductImageRows(product.images, product.name);
    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      brand: product.brand,
      category: product.category,
      base_price: product.base_price,
      compare_price: product.compare_price,
      is_active: product.is_active,
      created_at: product.created_at,
      updated_at: product.updated_at,
      image: toPrimaryProductImage(images),
    };
  });
}

const getCachedPublicProducts = unstable_cache(
  getPublicProductsFromDb,
  ['public-products'],
  { revalidate: 300, tags: ['products'] }
);

export async function getPublicProducts() {
  return getCachedPublicProducts();
}

export type CatalogSort = 'featured' | 'newest' | 'price-low' | 'price-high' | 'name';

export interface PublicCatalogQuery {
  search: string;
  category: string;
  sort: CatalogSort;
  page: number;
  pageSize: 12 | 24;
}

export interface PublicCatalogProduct {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category?: string;
  base_price: number;
  compare_price?: number;
  is_active: boolean;
  created_at?: string;
  image: {
    url: string;
    alt: string;
    width: number;
    height: number;
    blurDataUrl: string;
  } | null;
}

export interface PublicCatalogPage {
  items: PublicCatalogProduct[];
  categories: string[];
  total: number;
  page: number;
  pageSize: 12 | 24;
  totalPages: number;
}

const catalogRowSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  brand: z.string(),
  category: z.string().nullable(),
  base_price: z.union([z.number(), z.string()]),
  compare_price: z.union([z.number(), z.string()]).nullable(),
  is_active: z.boolean().nullable(),
  created_at: z.string().nullable(),
  images: z.unknown().optional(),
});

const catalogCategoryRowSchema = z.object({ category: z.string().nullable() });

async function getPublicCatalogPageFromDb(options: PublicCatalogQuery): Promise<PublicCatalogPage> {
  const supabase = getServiceSupabase();
  const { search, category, sort, page, pageSize } = options;
  const safeSearch = search
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');

  let query = supabase
    .from('products')
    .select(`
      id,
      name,
      slug,
      brand,
      category,
      base_price,
      compare_price,
      is_active,
      created_at,
      images:product_images(${PRODUCT_IMAGE_SELECT})
    `, { count: 'exact' })
    .eq('is_active', true);

  if (category) query = query.eq('category', category);
  if (safeSearch) {
    query = query.or(
      `name.ilike.%${safeSearch}%,brand.ilike.%${safeSearch}%,category.ilike.%${safeSearch}%`,
    );
  }

  if (sort === 'price-low') query = query.order('base_price', { ascending: true });
  if (sort === 'price-high') query = query.order('base_price', { ascending: false });
  if (sort === 'name') query = query.order('name', { ascending: true });
  if (sort === 'newest' || sort === 'featured') {
    if (sort === 'featured') query = query.order('is_featured', { ascending: false });
    query = query.order('created_at', { ascending: false });
  }

  const offset = (page - 1) * pageSize;
  const [productsResult, categoriesResult] = await Promise.all([
    query.order('id', { ascending: true }).range(offset, offset + pageSize - 1),
    supabase
      .from('products')
      .select('category')
      .eq('is_active', true)
      .not('category', 'is', null)
      .order('category', { ascending: true }),
  ]);

  if (productsResult.error) throw new Error(productsResult.error.message);

  const rows = z.array(catalogRowSchema).parse(productsResult.data ?? []);
  const items = rows.map((row): PublicCatalogProduct => {
    const images = mapProductImageRows(row.images, row.name);
    const image = toPrimaryProductImage(images);

    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      brand: row.brand,
      category: row.category ?? undefined,
      base_price: Number(row.base_price),
      compare_price: row.compare_price === null ? undefined : Number(row.compare_price),
      is_active: row.is_active ?? true,
      created_at: row.created_at ?? undefined,
      image,
    };
  });

  const categoryRows = categoriesResult.error
    ? []
    : z.array(catalogCategoryRowSchema).parse(categoriesResult.data ?? []);
  const categories = [...new Set(categoryRows.flatMap((row) => row.category ?? []))];
  const total = productsResult.count ?? 0;

  return {
    items,
    categories,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function getPublicCatalogPage(options: PublicCatalogQuery): Promise<PublicCatalogPage> {
  const cacheKey = JSON.stringify(options);
  const getCachedCatalogPage = unstable_cache(
    () => getPublicCatalogPageFromDb(options),
    ['public-catalog-page', cacheKey],
    { revalidate: 300, tags: ['products'] },
  );

  return getCachedCatalogPage();
}

async function getPublicProductSlugsFromDb(): Promise<string[]> {
  const { data, error } = await getServiceSupabase()
    .from('products')
    .select('id, slug')
    .eq('is_active', true)
    .order('slug', { ascending: true })
    .order('id', { ascending: true });

  if (error) throw new Error(error.message);
  return z.array(z.object({ slug: z.string().min(1) })).parse(data ?? []).map((row) => row.slug);
}

const getCachedPublicProductSlugs = unstable_cache(
  getPublicProductSlugsFromDb,
  ['public-product-slugs'],
  { revalidate: 300, tags: ['products'] },
);

export async function getPublicProductSlugs() {
  return getCachedPublicProductSlugs();
}

const sitemapProductRowSchema = z.object({
  slug: z.string().min(1),
  updated_at: z.string().nullable(),
});

const sitemapCategoryRowSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  created_at: z.string().nullable(),
});

export interface SitemapData {
  products: Array<{ slug: string; updated_at: string | null }>;
  categories: Array<{ slug: string; name: string; created_at: string | null }>;
}

async function getSitemapDataFromDb(): Promise<SitemapData> {
  const supabase = getAnonSupabase();
  const [productsResult, categoriesResult] = await Promise.all([
    supabase
      .from('products')
      .select('slug, updated_at')
      .eq('is_active', true)
      .order('updated_at', { ascending: false })
      .order('slug', { ascending: true }),
    supabase
      .from('categories')
      .select('slug, name, created_at')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('slug', { ascending: true }),
  ]);

  if (productsResult.error) throw new Error(productsResult.error.message);
  if (categoriesResult.error) throw new Error(categoriesResult.error.message);

  return {
    products: z.array(sitemapProductRowSchema).parse(productsResult.data ?? []),
    categories: z.array(sitemapCategoryRowSchema).parse(categoriesResult.data ?? []),
  };
}

const getCachedSitemapData = unstable_cache(
  getSitemapDataFromDb,
  ['sitemap-data'],
  { revalidate: 300, tags: ['products'] },
);

export async function getSitemapData(): Promise<SitemapData> {
  return getCachedSitemapData();
}

/**
 * Create a new product
 */
export async function createProduct(productData: {
  name: string;
  slug: string;
  brand: string;
  category: string;
  description: string;
  short_desc: string;
  benefits: string[];
  ingredients: string;
  how_to_use: string;
  skin_types: string[];
  volume: string;
  ph: string;
  shelf_life: string;
  certifications: string[];
  warnings: string;
  base_price: number;
  compare_price?: number;
  is_active?: boolean;
  tags?: string[];
}) {
  const supabase = getServiceSupabase();

  const { data, error } = await supabase
    .from('products')
    .insert([{
      ...productData,
      rating: 0,
      reviews_count: 0,
      is_active: productData.is_active ?? true,
    }])
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * Create product variants
 */
export async function createProductVariants(variants: {
  product_id: string;
  sku: string;
  size: string;
  price: number;
  inventory_count: number;
  is_available?: boolean;
}[]) {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('product_variants')
    .insert(variants.map(v => ({
      product_id: v.product_id,
      sku: v.sku,
      size: v.size,
      price: v.price,
      inventory_count: v.inventory_count,
      is_available: v.is_available ?? true,
    })))
    .select();

  if (error) throw new Error(error.message);
  return data ?? [];
}

/**
 * Delete a product (cascades to images, variants, reviews, etc.)
 */
export async function deleteProduct(id: string) {
  const supabase = getServiceSupabase();

  // 1. Clean up child records to avoid foreign key violations
  try {
    await supabase.from('product_images').delete().eq('product_id', id);
  } catch (_) {}
  try {
    await supabase.from('product_variants').delete().eq('product_id', id);
  } catch (_) {}
  try {
    await supabase.from('product_reviews').delete().eq('product_id', id);
  } catch (_) {}
  try {
    await supabase.from('cart_items').delete().eq('product_id', id);
  } catch (_) {}
  try {
    await supabase.from('wishlists').delete().eq('product_id', id);
  } catch (_) {}
  try {
    await supabase.from('order_items').delete().eq('product_id', id);
  } catch (_) {}

  // 2. Delete product from products table
  const { error } = await supabase
    .from('products')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('deleteProduct error:', error);
    throw new Error(error.message);
  }
  return true;
}

/**
 * Fetch a single product by ID with images + variants
 */
export async function getProductById(id: string) {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('products')
    .select(`
      *,
      images:product_images(${PRODUCT_IMAGE_SELECT}),
      variants:product_variants(*)
    `)
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  const { rating, reviews_count, ...productWithoutRatings } = data;
  void rating;
  void reviews_count;
  return {
    ...productWithoutRatings,
    description: getPublicProductDescription(data.slug, data.description),
    images: mapProductImageRows(data.images, data.name),
  };
}

/**
 * Safely update product variants for a product ID.
 * Updates existing variants in-place (avoiding unique SKU constraint violations),
 * inserts new variants, and cleans up unselected variants.
 */
export async function updateProductVariants(
  productId: string,
  sku: string,
  basePrice: number,
  inventory: number,
  sizes: string[]
) {
  const supabase = getServiceSupabase();

  // 1. Fetch current existing variants for this product
  const { data: existingVariants, error: fetchErr } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', productId);

  if (fetchErr) throw new Error(fetchErr.message);

  const existingList = existingVariants || [];

  const totalVariants = sizes.length || 1;
  const inventoryPerVariant = Math.max(1, Math.floor(inventory / totalVariants));

  const desiredSizes = sizes.length > 0 ? sizes : ['One Size'];
  const desiredVariants = desiredSizes.map((size) => ({
    size,
    sku: `${sku}-${size.replace(/[^a-zA-Z0-9]/g, '')}`,
    price: basePrice,
    inventory_count: inventoryPerVariant,
  }));

  const updatedIds = new Set<string>();
  const availableExisting = [...existingList];

  // 2. Perform in-place UPDATE for matching/reusable variants, or INSERT for new variants
  for (const desired of desiredVariants) {
    const sizeKey = desired.size.toLowerCase();

    // First check exact size match
    let matchIdx = availableExisting.findIndex(
      (v) => (v.size || '').toLowerCase() === sizeKey
    );

    // If no exact size match, reuse any remaining unassigned existing variant
    if (matchIdx === -1 && availableExisting.length > 0) {
      matchIdx = 0;
    }

    if (matchIdx !== -1) {
      const match = availableExisting[matchIdx];
      availableExisting.splice(matchIdx, 1);

      const { error: updateErr } = await supabase
        .from('product_variants')
        .update({
          sku: desired.sku,
          price: desired.price,
          inventory_count: desired.inventory_count,
          size: desired.size,
          is_available: true,
        })
        .eq('id', match.id);

      if (updateErr) throw new Error(updateErr.message);
      updatedIds.add(match.id);
    } else {
      // INSERT new variant
      const { data: newVar, error: insertErr } = await supabase
        .from('product_variants')
        .insert([
          {
            product_id: productId,
            sku: desired.sku,
            size: desired.size,
            price: desired.price,
            inventory_count: desired.inventory_count,
            is_available: true,
          },
        ])
        .select()
        .single();

      if (insertErr) throw new Error(insertErr.message);
      if (newVar?.id) updatedIds.add(newVar.id);
    }
  }

  // 3. Remove or deactivate any unselected variants that were omitted
  const unselectedVariants = existingList.filter((v) => !updatedIds.has(v.id));
  for (const unselected of unselectedVariants) {
    const { error: delErr } = await supabase
      .from('product_variants')
      .delete()
      .eq('id', unselected.id);

    if (delErr) {
      // If foreign key constraint prevents hard delete, set is_available = false
      await supabase
        .from('product_variants')
        .update({ is_available: false, inventory_count: 0 })
        .eq('id', unselected.id);
    }
  }

  const { data: finalVariants } = await supabase
    .from('product_variants')
    .select('*')
    .eq('product_id', productId)
    .eq('is_available', true);

  return finalVariants ?? [];
}

/**
 * Update a product
 */
export async function updateProduct(id: string, updates: Partial<{
  name: string;
  slug: string;
  description: string;
  brand: string;
  category: string;
  base_price: number;
  compare_price: number | null;
  is_active: boolean;
  is_featured: boolean;
  tags: string[];
  short_desc: string;
  benefits: string[];
  ingredients: string;
  how_to_use: string;
  skin_types: string[];
  volume: string;
  ph: string;
  shelf_life: string;
  certifications: string[];
  warnings: string;
}>) {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

// ============================================================
// ORDERS
// ============================================================

/**
 * Fetch all orders for admin with order items
 */
export async function getAdminOrders() {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('orders')
    .select(`
      *,
      items:order_items(*)
    `)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return data ?? [];
}

/**
 * Create an order with items
 */
export async function createOrder(orderData: {
  user_id?: string;
  subtotal: number;
  shipping: number;
  tax: number;
  discount?: number;
  total: number;
  currency?: string;
  shipping_address: object;
  stripe_payment_intent_id?: string;
  stripe_session_id?: string;
  coupon_code?: string;
  notes?: string;
}, items: {
  product_id?: string;
  variant_id?: string;
  product_name: string;
  product_image?: string;
  sku?: string;
  size?: string;
  color?: string;
  price: number;
  quantity: number;
}[]) {
  const supabase = getServiceSupabase();

  // Insert order (order_number auto-generated by trigger)
  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert([{ ...orderData, order_number: '' }])
    .select()
    .single();

  if (orderError) throw new Error(orderError.message);

  // Insert order items
  const orderItems = items.map(item => ({
    ...item,
    order_id: order.id,
  }));

  const { error: itemsError } = await supabase
    .from('order_items')
    .insert(orderItems);

  if (itemsError) throw new Error(itemsError.message);

  return order;
}

/**
 * Update order status
 */
export async function updateOrderStatus(id: string, status: string) {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('orders')
    .update({ status })
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

/**
 * Update order payment status
 */
export async function updateOrderPaymentStatus(id: string, payment_status: string) {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('orders')
    .update({ payment_status })
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return data;
}

// ============================================================
// ADMIN DASHBOARD STATS
// ============================================================

const MAX_CONCURRENT_SUPABASE_REQUESTS = 3;

function getSettledQueryValue<T extends { error?: unknown }>(
  result: PromiseSettledResult<T>,
  queryName: string
) {
  if (result.status === 'rejected') {
    console.error(`[dashboard-stats] ${queryName} request failed:`, result.reason);
    return null;
  }

  if (result.value.error) {
    console.error(`[dashboard-stats] ${queryName} query failed:`, result.value.error);
  }

  return result.value;
}

/**
 * Get real-time dashboard statistics
 */
export async function getDashboardStats() {
  const supabase = getServiceSupabase();
  const startedAt = performance.now();

  const firstBatch = await Promise.allSettled([
    supabase.from('orders').select('*', { count: 'exact', head: true }),
    supabase.from('orders').select('total').eq('status', 'confirmed'),
    supabase.from('products').select('*', { count: 'exact', head: true }).eq('is_active', true),
  ]);
  const secondBatch = await Promise.allSettled([
    supabase.from('profiles').select('*', { count: 'exact', head: true }),
    supabase
      .from('orders')
      .select('*, items:order_items(*)')
      .order('created_at', { ascending: false })
      .limit(5),
  ]);

  const [ordersResult, revenueResult, productsResult] = firstBatch;
  const [customersResult, recentOrdersResult] = secondBatch;
  const ordersResponse = getSettledQueryValue(ordersResult, 'total orders');
  const revenueResponse = getSettledQueryValue(revenueResult, 'revenue');
  const productsResponse = getSettledQueryValue(productsResult, 'total products');
  const customersResponse = getSettledQueryValue(customersResult, 'total customers');
  const recentOrdersResponse = getSettledQueryValue(recentOrdersResult, 'recent orders');

  console.info(
    `[dashboard-stats] completed in ${Math.round(performance.now() - startedAt)}ms with max ${MAX_CONCURRENT_SUPABASE_REQUESTS} concurrent requests`
  );

  const totalOrders = ordersResponse?.count ?? 0;
  const revenueData = z.array(z.object({
    total: z.union([z.number(), z.string()]),
  })).parse(revenueResponse?.data ?? []);
  const totalProducts = productsResponse?.count ?? 0;
  const totalCustomers = customersResponse?.count ?? 0;
  const recentOrders = recentOrdersResponse?.data ?? [];
  const totalRevenue = revenueData.reduce((sum, order) => sum + Number(order.total), 0);
  const averageOrderValue = (totalOrders ?? 0) > 0 ? totalRevenue / (totalOrders ?? 1) : 0;

  return {
    totalRevenue,
    totalOrders: totalOrders ?? 0,
    totalProducts: totalProducts ?? 0,
    totalCustomers: totalCustomers ?? 0,
    averageOrderValue,
    recentOrders: recentOrders ?? [],
  };
}

// ============================================================
// NEWSLETTER
// ============================================================

/**
 * Subscribe an email to the newsletter
 */
export async function subscribeNewsletter(email: string) {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('newsletter_subscribers')
    .insert([{ email }])
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new Error('already_subscribed');
    throw new Error(error.message);
  }
  return data;
}

// ============================================================
// CONTACT MESSAGES
// ============================================================

/**
 * Save a contact form submission
 */
export async function createContactMessage(data: {
  name: string;
  email: string;
  subject?: string;
  message: string;
}) {
  const supabase = getServiceSupabase();
  const { data: message, error } = await supabase
    .from('contact_messages')
    .insert([data])
    .select()
    .single();

  if (error) throw new Error(error.message);
  return message;
}

/**
 * Get all contact messages (admin)
 */
export async function getContactMessages() {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('contact_messages')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return data ?? [];
}

// ============================================================
// REVIEWS
// ============================================================

/**
 * Fetch featured reviews (approved + ordered by rating desc, then recent)
 * Limited to specified count (default 3)
 */
async function getFeaturedReviewsFromDb(limit: number = 3) {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('product_reviews')
    .select(`
      id,
      product_id,
      user_id,
      rating,
      body,
      user:profiles(full_name)
    `)
    .eq('is_approved', true)
    .order('rating', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  const reviews = data ?? [];
  const userIds = [...new Set(reviews.map((review) => review.user_id).filter(Boolean))];
  if (userIds.length === 0) {
    return reviews.map(({ id, rating, body, user }) => ({
      id,
      rating,
      body,
      user,
      is_verified: false,
    }));
  }

  const { data: orders, error: ordersError } = await supabase
    .from('orders')
    .select('id,user_id')
    .in('user_id', userIds);
  if (ordersError) throw new Error(ordersError.message);

  const orderUsers = new Map((orders ?? []).map((order) => [order.id, order.user_id]));
  const orderIds = [...orderUsers.keys()];
  const productIds = [...new Set(reviews.map((review) => review.product_id))];
  const purchasedPairs = new Set<string>();

  if (orderIds.length > 0 && productIds.length > 0) {
    const { data: items, error: itemsError } = await supabase
      .from('order_items')
      .select('order_id,product_id')
      .in('order_id', orderIds)
      .in('product_id', productIds);
    if (itemsError) throw new Error(itemsError.message);

    for (const item of items ?? []) {
      const userId = orderUsers.get(item.order_id);
      if (userId && item.product_id) purchasedPairs.add(`${userId}:${item.product_id}`);
    }
  }

  return reviews.map(({ id, user_id, product_id, rating, body, user }) => ({
    id,
    rating,
    body,
    user,
    is_verified: purchasedPairs.has(`${user_id}:${product_id}`),
  }));
}

const getCachedFeaturedReviews = unstable_cache(
  getFeaturedReviewsFromDb,
  ['featured-reviews'],
  { revalidate: 300, tags: ['reviews'] }
);

export async function getFeaturedReviews(limit: number = 3) {
  return getCachedFeaturedReviews(limit);
}

const approvedProductReviewRowSchema = z.object({
  id: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  title: z.string().nullable().optional(),
  body: z.string().nullable().optional(),
  is_verified: z.boolean().nullable().optional(),
  created_at: z.string().nullable().optional(),
  user: z.union([
    z.object({ full_name: z.string().nullable() }),
    z.array(z.object({ full_name: z.string().nullable() })),
  ]).nullable().optional(),
});

export interface ApprovedProductReview {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  is_verified: boolean;
  created_at: string | null;
  authorName: string;
}

async function getApprovedProductReviewsFromDb(productId: string): Promise<ApprovedProductReview[]> {
  // Use service role on the server to display only public author first/full name
  // on approved reviews without exposing profiles rows to public RLS queries.
  const { data, error } = await getServiceSupabase()
    .from('product_reviews')
    .select('id, rating, title, body, is_verified, created_at, user:profiles(full_name)')
    .eq('product_id', productId)
    .eq('is_approved', true)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  const rows = z.array(approvedProductReviewRowSchema).parse(data ?? []);
  return rows.map((row) => {
    const profile = Array.isArray(row.user) ? row.user[0] : row.user;
    const authorName = profile?.full_name?.trim().replace(/\s+/g, ' ') || 'Customer';
    return {
      id: row.id,
      rating: row.rating,
      title: row.title ?? null,
      body: row.body ?? null,
      is_verified: Boolean(row.is_verified),
      created_at: row.created_at ?? null,
      authorName,
    };
  });
}

export async function getApprovedProductReviews(productId: string): Promise<ApprovedProductReview[]> {
  const getCachedProductReviews = unstable_cache(
    () => getApprovedProductReviewsFromDb(productId),
    ['approved-product-reviews', productId],
    { revalidate: 300, tags: ['products', 'reviews', `product-reviews:${productId}`] },
  );

  return getCachedProductReviews();
}

async function getRelatedProductsFromDb(
  productId: string,
  category?: string | null,
  limit: number = 4,
): Promise<PublicCatalogProduct[]> {
  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('products')
    .select(`
      id,
      name,
      slug,
      brand,
      category,
      base_price,
      compare_price,
      is_active,
      created_at,
      images:product_images(${PRODUCT_IMAGE_SELECT})
    `)
    .eq('is_active', true)
    .neq('id', productId)
    .order('created_at', { ascending: false })
    .limit(Math.max(limit * 3, 12));

  if (error) throw new Error(error.message);

  const rows = z.array(catalogRowSchema).parse(data ?? []);
  const normalizedCategory = category?.trim().toLowerCase() ?? '';
  const sorted = [...rows].sort((a, b) => {
    const aSame = normalizedCategory && (a.category ?? '').trim().toLowerCase() === normalizedCategory ? 1 : 0;
    const bSame = normalizedCategory && (b.category ?? '').trim().toLowerCase() === normalizedCategory ? 1 : 0;
    return bSame - aSame;
  });

  return sorted.slice(0, limit).map((row): PublicCatalogProduct => {
    const images = mapProductImageRows(row.images, row.name);
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      brand: row.brand,
      category: row.category ?? undefined,
      base_price: Number(row.base_price),
      compare_price: row.compare_price === null ? undefined : Number(row.compare_price),
      is_active: row.is_active ?? true,
      created_at: row.created_at ?? undefined,
      image: toPrimaryProductImage(images),
    };
  });
}

export async function getRelatedProducts(
  productId: string,
  category?: string | null,
  limit: number = 4,
): Promise<PublicCatalogProduct[]> {
  const safeCategory = category?.trim() || 'all';
  const getCachedRelated = unstable_cache(
    () => getRelatedProductsFromDb(productId, category, limit),
    ['related-products', productId, safeCategory, String(limit)],
    { revalidate: 300, tags: ['products'] },
  );

  return getCachedRelated();
}
