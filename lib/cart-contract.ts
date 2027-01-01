import { z } from '@/lib/zod-csp';

export const CART_STORAGE_KEY = 'mivessora-cart-v4';
export const LEGACY_CART_STORAGE_KEY = 'cart-storage';
export const CART_STORAGE_VERSION = 4;
export const MAX_CART_LINE_QTY = 10;

export const cartLineSchema = z.object({
  variant_id: z.string().trim().min(1).max(100),
  quantity: z.number().int().min(1).max(MAX_CART_LINE_QTY),
});

export type PersistedCartLine = z.infer<typeof cartLineSchema>;

export const persistedCartStateSchema = z.object({
  cartLines: z.array(cartLineSchema).max(50).default([]),
  wishlist: z.array(z.unknown()).max(100).default([]),
});

export const uuidSchema = z.string().uuid('Invalid variant identifier.');

export const addCartItemBodySchema = z
  .object({
    variantId: uuidSchema,
    quantity: z.number().int().min(1).max(MAX_CART_LINE_QTY).default(1),
    expectedPrice: z.number().finite().min(0).optional(),
  })
  .strict();

export const updateCartItemBodySchema = z
  .object({
    variantId: uuidSchema,
    quantity: z.number().int().min(0).max(MAX_CART_LINE_QTY),
    expectedPrice: z.number().finite().min(0).optional(),
  })
  .strict();

export const syncCartBodySchema = z
  .object({
    lines: z.array(cartLineSchema).max(50).default([]),
    expectedPrices: z.record(z.string(), z.number().finite().min(0)).optional(),
  })
  .strict();

export const mergeCartBodySchema = z
  .object({
    guestItems: z
      .array(
        z.object({
          variantId: uuidSchema,
          quantity: z.number().int().min(1).max(MAX_CART_LINE_QTY),
          expectedPrice: z.number().finite().min(0).optional(),
        }),
      )
      .max(50)
      .optional()
      .default([]),
  })
  .strict();

export interface StockWarning {
  variantId: string;
  productName: string;
  type: 'low_stock' | 'adjusted' | 'out_of_stock';
  availableStock: number;
  requestedQuantity: number;
  message: string;
}

export interface PriceChangeNotice {
  variantId: string;
  productName: string;
  previousPrice: number;
  currentPrice: number;
  message: string;
}

export interface HydratedCartProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand: string;
  base_price: number;
  is_active: boolean;
  category: string;
  images: Array<{
    id: string;
    product_id?: string;
    url: string;
    alt: string;
    position: number;
    width?: number;
    height?: number;
    blurDataUrl?: string;
    isPrimary?: boolean;
  }>;
}

export interface HydratedCartVariant {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color?: string;
  price: number;
  inventory_count: number;
  low_stock_threshold: number;
  is_available: boolean;
}

export interface HydratedCartItem {
  id: string;
  product: HydratedCartProduct;
  variant: HydratedCartVariant;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
  lowStockMessage: string | null;
}

export interface ServerCartPayload {
  items: HydratedCartItem[];
  cartLines: PersistedCartLine[];
  subtotal: number;
  shipping: number;
  total: number;
  itemCount: number;
  stockWarnings: StockWarning[];
  priceChanges: PriceChangeNotice[];
}
