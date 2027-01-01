import 'server-only';

import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import type { NextResponse } from 'next/server';
import {
  MAX_CART_LINE_QTY,
  type HydratedCartItem,
  type PersistedCartLine,
  type PriceChangeNotice,
  type ServerCartPayload,
  type StockWarning,
} from '@/lib/cart-contract';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_COST } from '@/lib/constants/config';
import { mapProductImageRows, PRODUCT_IMAGE_SELECT } from '@/lib/supabase/product-images';
import { createClient, getServiceSupabase } from '@/lib/supabase/server';

export const GUEST_CART_COOKIE = 'mivessora_cart_sid';
const GUEST_CART_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const CART_EXPIRY_MS = GUEST_CART_TTL_SECONDS * 1000;

interface RawVariantRow {
  id: string;
  product_id: string;
  sku: string;
  size: string | null;
  color: string | null;
  price: number | string;
  inventory_count?: number | null;
  stock_quantity?: number | null;
  low_stock_threshold?: number | null;
  is_available: boolean | null;
}

interface RawProductRow {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category: string | null;
  description: string | null;
  base_price: number | string;
  is_active: boolean | null;
  images?: unknown;
}

function isMissingCartTableOrColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    (error.message ?? '').includes('does not exist') ||
    (error.message ?? '').includes('schema cache')
  );
}

export function hashGuestSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function attachGuestCartCookie(response: NextResponse, rawToken: string): void {
  response.cookies.set(GUEST_CART_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: GUEST_CART_TTL_SECONDS,
  });
}

export interface ResolvedCartIdentity {
  mode: 'user' | 'guest';
  userId: string | null;
  rlsClient: SupabaseClient | null;
  guestRawToken: string | null;
  guestTokenHash: string | null;
  shouldSetGuestCookie: boolean;
}

export async function resolveCartIdentity(options?: {
  createGuestIfMissing?: boolean;
}): Promise<ResolvedCartIdentity> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      return {
        mode: 'user',
        userId: user.id,
        rlsClient: supabase,
        guestRawToken: null,
        guestTokenHash: null,
        shouldSetGuestCookie: false,
      };
    }
  } catch {
    // Proceed as guest
  }

  const cookieStore = await cookies();
  const existingToken = cookieStore.get(GUEST_CART_COOKIE)?.value?.trim();
  if (existingToken && existingToken.length >= 24 && existingToken.length <= 128) {
    return {
      mode: 'guest',
      userId: null,
      rlsClient: null,
      guestRawToken: existingToken,
      guestTokenHash: hashGuestSessionToken(existingToken),
      shouldSetGuestCookie: false,
    };
  }

  if (options?.createGuestIfMissing) {
    const generated = crypto.randomBytes(32).toString('base64url');
    return {
      mode: 'guest',
      userId: null,
      rlsClient: null,
      guestRawToken: generated,
      guestTokenHash: hashGuestSessionToken(generated),
      shouldSetGuestCookie: true,
    };
  }

  return {
    mode: 'guest',
    userId: null,
    rlsClient: null,
    guestRawToken: null,
    guestTokenHash: null,
    shouldSetGuestCookie: false,
  };
}

function getActiveClient(identity: ResolvedCartIdentity): SupabaseClient {
  return identity.mode === 'user' && identity.rlsClient
    ? identity.rlsClient
    : getServiceSupabase();
}

export async function getOrCreateActiveCartId(
  identity: ResolvedCartIdentity,
): Promise<{ cartId: string | null; migrationPending: boolean }> {
  const client = getActiveClient(identity);

  if (identity.mode === 'user' && identity.userId) {
    const existing = await client
      .from('carts')
      .select('id, expires_at')
      .eq('user_id', identity.userId)
      .eq('status', 'active')
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();

    if (isMissingCartTableOrColumn(existing.error)) {
      return { cartId: null, migrationPending: true };
    }

    if (existing.data?.id) {
      return { cartId: existing.data.id, migrationPending: false };
    }

    const nextExpiry = new Date(Date.now() + CART_EXPIRY_MS).toISOString();
    const created = await client
      .from('carts')
      .insert({
        user_id: identity.userId,
        status: 'active',
        expires_at: nextExpiry,
      })
      .select('id')
      .single();

    if (isMissingCartTableOrColumn(created.error)) {
      return { cartId: null, migrationPending: true };
    }
    if (created.data?.id) {
      return { cartId: created.data.id, migrationPending: false };
    }
    return { cartId: null, migrationPending: false };
  }

  if (!identity.guestTokenHash) {
    return { cartId: null, migrationPending: false };
  }

  const existingGuest = await client
    .from('carts')
    .select('id, expires_at')
    .eq('session_token_hash', identity.guestTokenHash)
    .eq('status', 'active')
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (isMissingCartTableOrColumn(existingGuest.error)) {
    return { cartId: null, migrationPending: true };
  }

  if (existingGuest.data?.id) {
    return { cartId: existingGuest.data.id, migrationPending: false };
  }

  const nextExpiry = new Date(Date.now() + CART_EXPIRY_MS).toISOString();
  const createdGuest = await client
    .from('carts')
    .insert({
      session_token_hash: identity.guestTokenHash,
      status: 'active',
      expires_at: nextExpiry,
    })
    .select('id')
    .single();

  if (isMissingCartTableOrColumn(createdGuest.error)) {
    return { cartId: null, migrationPending: true };
  }
  return { cartId: createdGuest.data?.id ?? null, migrationPending: false };
}

export async function readDbCartLines(
  identity: ResolvedCartIdentity,
): Promise<{ cartId: string | null; lines: PersistedCartLine[]; migrationPending: boolean }> {
  const { cartId, migrationPending } = await getOrCreateActiveCartId(identity);
  if (migrationPending) {
    // Pre-migration 012: read legacy authenticated user_id rows if signed in, otherwise empty.
    if (identity.mode === 'user' && identity.userId && identity.rlsClient) {
      const legacy = await identity.rlsClient
        .from('cart_items')
        .select('variant_id, quantity')
        .eq('user_id', identity.userId);
      const lines: PersistedCartLine[] = (legacy.data ?? [])
        .filter((r) => Boolean(r.variant_id) && Number(r.quantity) >= 1)
        .map((r) => ({
          variant_id: r.variant_id,
          quantity: Math.min(MAX_CART_LINE_QTY, Math.max(1, Number(r.quantity))),
        }));
      return { cartId: null, lines, migrationPending: true };
    }
    return { cartId: null, lines: [], migrationPending: true };
  }

  if (!cartId) {
    return { cartId: null, lines: [], migrationPending: false };
  }

  const client = getActiveClient(identity);
  const { data, error } = await client
    .from('cart_items')
    .select('variant_id, quantity')
    .eq('cart_id', cartId)
    .order('created_at', { ascending: true });

  if (error) {
    if (isMissingCartTableOrColumn(error)) {
      return { cartId: null, lines: [], migrationPending: true };
    }
    throw new Error(error.message);
  }

  const lines: PersistedCartLine[] = (data ?? [])
    .filter((row) => Boolean(row.variant_id))
    .map((row) => ({
      variant_id: row.variant_id,
      quantity: Math.min(MAX_CART_LINE_QTY, Math.max(1, Number(row.quantity || 1))),
    }));

  return { cartId, lines, migrationPending: false };
}

async function fetchVariantsWithProducts(variantIds: string[]): Promise<{
  variantMap: Map<string, RawVariantRow>;
  productMap: Map<string, RawProductRow>;
}> {
  const uniqueIds = Array.from(new Set(variantIds)).filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
  );
  if (uniqueIds.length === 0) {
    return { variantMap: new Map(), productMap: new Map() };
  }

  const service = getServiceSupabase();
  let variantRes = await service
    .from('product_variants')
    .select(
      'id, product_id, sku, size, color, price, inventory_count, stock_quantity, low_stock_threshold, is_available',
    )
    .in('id', uniqueIds);

  if (isMissingCartTableOrColumn(variantRes.error)) {
    variantRes = (await service
      .from('product_variants')
      .select('id, product_id, sku, size, color, price, inventory_count, is_available')
      .in('id', uniqueIds)) as unknown as typeof variantRes;
  }

  if (variantRes.error) {
    throw new Error(variantRes.error.message);
  }

  const variants = (variantRes.data ?? []) as unknown as RawVariantRow[];
  const variantMap = new Map<string, RawVariantRow>(variants.map((v) => [v.id, v]));
  const productIds = Array.from(new Set(variants.map((v) => v.product_id)));

  if (productIds.length === 0) {
    return { variantMap, productMap: new Map() };
  }

  const prodRes = await service
    .from('products')
    .select(
      `id, name, slug, brand, category, description, base_price, is_active, images:product_images(${PRODUCT_IMAGE_SELECT})`,
    )
    .in('id', productIds);

  if (prodRes.error) {
    throw new Error(prodRes.error.message);
  }

  const products = (prodRes.data ?? []) as unknown as RawProductRow[];
  const productMap = new Map<string, RawProductRow>(products.map((p) => [p.id, p]));
  return { variantMap, productMap };
}

export async function hydrateAndRecalculateCart(
  lines: PersistedCartLine[],
  expectedPrices?: Record<string, number>,
): Promise<ServerCartPayload> {
  const normalizedMap = new Map<string, number>();
  for (const line of lines) {
    if (!line.variant_id) continue;
    const prev = normalizedMap.get(line.variant_id) ?? 0;
    normalizedMap.set(
      line.variant_id,
      Math.min(MAX_CART_LINE_QTY, prev + Math.max(1, Math.floor(line.quantity))),
    );
  }

  const uniqueLines: PersistedCartLine[] = Array.from(normalizedMap.entries()).map(
    ([variant_id, quantity]) => ({ variant_id, quantity }),
  );

  const { variantMap, productMap } = await fetchVariantsWithProducts(
    uniqueLines.map((l) => l.variant_id),
  );

  const items: HydratedCartItem[] = [];
  const validLines: PersistedCartLine[] = [];
  const stockWarnings: StockWarning[] = [];
  const priceChanges: PriceChangeNotice[] = [];

  for (const line of uniqueLines) {
    const variant = variantMap.get(line.variant_id);
    const product = variant ? productMap.get(variant.product_id) : undefined;

    if (!variant || !product || product.is_active === false) {
      stockWarnings.push({
        variantId: line.variant_id,
        productName: product?.name ?? 'Item',
        type: 'out_of_stock',
        availableStock: 0,
        requestedQuantity: line.quantity,
        message: `${product?.name ?? 'This item'} is no longer available and was removed.`,
      });
      continue;
    }

    const stock = Math.max(
      0,
      Number(variant.stock_quantity ?? variant.inventory_count ?? 0),
    );
    const lowStockThreshold = Math.max(1, Number(variant.low_stock_threshold ?? 5));
    const unitPrice = Number(variant.price ?? product.base_price ?? 0);

    if (variant.is_available === false || stock < 1) {
      stockWarnings.push({
        variantId: variant.id,
        productName: product.name,
        type: 'out_of_stock',
        availableStock: 0,
        requestedQuantity: line.quantity,
        message: `${product.name} is currently out of stock and was removed.`,
      });
      continue;
    }

    const clampedQty = Math.min(MAX_CART_LINE_QTY, stock, line.quantity);
    let lowStockMessage: string | null = null;

    if (clampedQty < line.quantity) {
      stockWarnings.push({
        variantId: variant.id,
        productName: product.name,
        type: 'adjusted',
        availableStock: stock,
        requestedQuantity: line.quantity,
        message: `Quantity for ${product.name} adjusted to ${clampedQty} (only ${stock} left).`,
      });
    } else if (stock <= lowStockThreshold) {
      lowStockMessage = `Only ${stock} left`;
      stockWarnings.push({
        variantId: variant.id,
        productName: product.name,
        type: 'low_stock',
        availableStock: stock,
        requestedQuantity: clampedQty,
        message: `Only ${stock} left for ${product.name}.`,
      });
    }

    const expectedPrice = expectedPrices?.[variant.id];
    if (
      typeof expectedPrice === 'number' &&
      Number.isFinite(expectedPrice) &&
      Math.abs(expectedPrice - unitPrice) > 0.01
    ) {
      priceChanges.push({
        variantId: variant.id,
        productName: product.name,
        previousPrice: expectedPrice,
        currentPrice: unitPrice,
        message: `Price updated for ${product.name}: Rs. ${unitPrice.toLocaleString()}.`,
      });
    }

    const lineSubtotal = Math.round(unitPrice * clampedQty * 100) / 100;
    const mappedImages = mapProductImageRows(product.images, product.name);

    validLines.push({ variant_id: variant.id, quantity: clampedQty });
    items.push({
      id: `${product.id}-${variant.id}`,
      product: {
        id: product.id,
        name: product.name,
        slug: product.slug,
        description: product.description ?? '',
        brand: product.brand,
        base_price: Number(product.base_price),
        is_active: true,
        category: product.category ?? '',
        images: mappedImages.map((img) => ({
          id: img.id,
          product_id: product.id,
          url: img.url,
          alt: img.alt,
          position: img.position,
          width: img.width,
          height: img.height,
          blurDataUrl: img.blurDataUrl,
          isPrimary: img.isPrimary,
        })),
      },
      variant: {
        id: variant.id,
        product_id: variant.product_id,
        sku: variant.sku,
        size: variant.size ?? 'Standard',
        color: variant.color ?? undefined,
        price: unitPrice,
        inventory_count: stock,
        low_stock_threshold: lowStockThreshold,
        is_available: stock > 0,
      },
      quantity: clampedQty,
      unitPrice,
      lineSubtotal,
      lowStockMessage,
    });
  }

  const subtotal = Math.round(items.reduce((sum, i) => sum + i.lineSubtotal, 0) * 100) / 100;
  const shipping =
    subtotal === 0 ? 0 : subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_COST;
  const total = Math.round((subtotal + shipping) * 100) / 100;
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  return {
    items,
    cartLines: validLines,
    subtotal,
    shipping,
    total,
    itemCount,
    stockWarnings,
    priceChanges,
  };
}

export async function persistDbCartLines(
  identity: ResolvedCartIdentity,
  cartId: string | null,
  lines: PersistedCartLine[],
  items: HydratedCartItem[],
): Promise<void> {
  const client = getActiveClient(identity);
  const productByVariant = new Map(items.map((i) => [i.variant.id, i.product.id]));

  if (!cartId) {
    // Pre-012 fallback for authenticated user_id rows only.
    if (identity.mode === 'user' && identity.userId && identity.rlsClient) {
      await identity.rlsClient.from('cart_items').delete().eq('user_id', identity.userId);
      if (lines.length > 0) {
        const rows = lines
          .filter((l) => productByVariant.has(l.variant_id))
          .map((l) => ({
            user_id: identity.userId,
            product_id: productByVariant.get(l.variant_id)!,
            variant_id: l.variant_id,
            quantity: l.quantity,
          }));
        if (rows.length > 0) {
          await identity.rlsClient.from('cart_items').insert(rows);
        }
      }
    }
    return;
  }

  const nextExpiry = new Date(Date.now() + CART_EXPIRY_MS).toISOString();
  await client.from('carts').update({ expires_at: nextExpiry, updated_at: new Date().toISOString() }).eq('id', cartId);

  const validVariantSet = new Set(lines.map((l) => l.variant_id));
  const { data: existingRows } = await client
    .from('cart_items')
    .select('id, variant_id')
    .eq('cart_id', cartId);

  const toDelete = (existingRows ?? [])
    .filter((row) => !validVariantSet.has(row.variant_id))
    .map((row) => row.id);
  if (toDelete.length > 0) {
    await client.from('cart_items').delete().in('id', toDelete);
  }

  for (const line of lines) {
    const existingRow = (existingRows ?? []).find((r) => r.variant_id === line.variant_id);
    if (existingRow) {
      await client
        .from('cart_items')
        .update({ quantity: line.quantity, updated_at: new Date().toISOString() })
        .eq('id', existingRow.id);
    } else {
      await client.from('cart_items').insert({
        cart_id: cartId,
        user_id: identity.userId,
        product_id: productByVariant.get(line.variant_id) ?? null,
        variant_id: line.variant_id,
        quantity: line.quantity,
      });
    }
  }
}

export async function markActiveCartConverted(): Promise<void> {
  try {
    const identity = await resolveCartIdentity({ createGuestIfMissing: false });
    if (identity.mode === 'user' && identity.userId && identity.rlsClient) {
      const { error: cartError } = await identity.rlsClient
        .from('carts')
        .update({ status: 'converted', updated_at: new Date().toISOString() })
        .eq('user_id', identity.userId)
        .eq('status', 'active');
      if (isMissingCartTableOrColumn(cartError)) {
        await identity.rlsClient.from('cart_items').delete().eq('user_id', identity.userId);
      } else {
        await identity.rlsClient.from('cart_items').delete().eq('user_id', identity.userId);
      }
      return;
    }

    if (identity.guestTokenHash) {
      const service = getServiceSupabase();
      const { data: guestCart } = await service
        .from('carts')
        .select('id')
        .eq('session_token_hash', identity.guestTokenHash)
        .eq('status', 'active')
        .maybeSingle();
      if (guestCart?.id) {
        await service.from('cart_items').delete().eq('cart_id', guestCart.id);
        await service
          .from('carts')
          .update({ status: 'converted', updated_at: new Date().toISOString() })
          .eq('id', guestCart.id);
      }
    }
  } catch (err) {
    console.warn('[markActiveCartConverted] skipped:', err);
  }
}
