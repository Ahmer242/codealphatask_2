import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { announcePolite } from '@/lib/a11y/announcer';
import {
  CART_STORAGE_KEY,
  CART_STORAGE_VERSION,
  LEGACY_CART_STORAGE_KEY,
  MAX_CART_LINE_QTY,
  persistedCartStateSchema,
  type PersistedCartLine,
  type PriceChangeNotice,
  type ServerCartPayload,
  type StockWarning,
} from '@/lib/cart-contract';
import {
  CART_CONSTANTS,
  FREE_SHIPPING_THRESHOLD,
  STANDARD_SHIPPING_COST,
} from '@/lib/constants/config';

export interface ProductImage {
  id: string;
  product_id?: string;
  url: string;
  alt: string;
  position: number;
  width?: number;
  height?: number;
  blurDataUrl?: string;
  isPrimary?: boolean;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  short_desc?: string | null;
  benefits?: string[] | null;
  ingredients?: string | null;
  how_to_use?: string | null;
  skin_types?: string[] | null;
  volume?: string | null;
  ph?: string | null;
  shelf_life?: string | null;
  certifications?: string[] | null;
  warnings?: string | null;
  brand: string;
  base_price: number;
  is_active: boolean;
  category: string;
  image?: ProductImage | null;
  images?: ProductImage[];
  created_at?: string;
  updated_at?: string;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color?: string;
  price: number;
  inventory_count: number;
  low_stock_threshold?: number;
  is_available: boolean;
}

export interface CartItem {
  id: string;
  product: Product;
  variant: ProductVariant;
  quantity: number;
}

export interface WishlistItem {
  id: string;
  product: Product;
  variant: ProductVariant;
  addedAt: string;
}

interface PersistedStorageEnvelope {
  state: {
    cartLines: PersistedCartLine[];
    wishlist: WishlistItem[];
  };
  version: number;
}

interface CartStore {
  cartLines: PersistedCartLine[];
  items: CartItem[];
  wishlist: WishlistItem[];
  serverCartLoaded: boolean;
  isSyncingCart: boolean;
  stockWarnings: StockWarning[];
  priceChanges: PriceChangeNotice[];
  addItem: (product: Product, variant: ProductVariant, quantity?: number) => boolean;
  removeItem: (itemId: string) => void;
  updateQuantity: (itemId: string, quantity: number) => boolean;
  clearCart: () => void;
  getItemCount: () => number;
  getSubtotal: () => number;
  getShipping: () => number;
  getTax: () => number;
  getTotalPrice: () => number;
  validateItem: (itemId: string) => boolean;
  getCartItems: () => CartItem[];
  isEmpty: () => boolean;
  syncWithServer: () => Promise<void>;
  applyServerCart: (payload: ServerCartPayload) => void;
  addToWishlist: (product: Product, variant: ProductVariant) => boolean;
  removeFromWishlist: (itemId: string) => void;
  getWishlistCount: () => number;
  getWishlistItems: () => WishlistItem[];
  isInWishlist: (productId: string, variantId: string) => boolean;
  clearWishlist: () => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeImageUrl(rawUrl: string | undefined | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.length > 300) {
    return '';
  }
  return rawUrl;
}

function sanitizePersistedWishlist(rawWishlist: unknown[]): WishlistItem[] {
  const clean: WishlistItem[] = [];
  for (const entry of rawWishlist) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Partial<WishlistItem>;
    if (!item.product?.id || !item.variant?.id) continue;

    const firstImage = item.product.images?.[0] ?? item.product.image;
    const rawUrl = typeof firstImage === 'string' ? firstImage : firstImage?.url;
    const cleanUrl = sanitizeImageUrl(rawUrl);
    const cleanBlurUrl =
      typeof firstImage === 'object' && firstImage
        ? sanitizeImageUrl(firstImage.blurDataUrl)
        : '';

    clean.push({
      id: item.id || `${item.product.id}-${item.variant.id}`,
      addedAt: item.addedAt || new Date().toISOString(),
      product: {
        id: item.product.id,
        name: item.product.name || '',
        slug: item.product.slug || '',
        description: '',
        brand: item.product.brand || 'MIVESSORA',
        base_price: Number(item.product.base_price || 0),
        is_active: item.product.is_active !== false,
        category: item.product.category || '',
        images: cleanUrl
          ? [
              {
                id: `${item.product.id}-img`,
                product_id: item.product.id,
                url: cleanUrl,
                alt:
                  typeof firstImage === 'object' && firstImage?.alt
                    ? firstImage.alt
                    : item.product.name || '',
                position: 1,
                ...(cleanBlurUrl ? { blurDataUrl: cleanBlurUrl } : {}),
              },
            ]
          : [],
      },
      variant: {
        id: item.variant.id,
        product_id: item.variant.product_id || item.product.id,
        sku: item.variant.sku || '',
        size: item.variant.size || 'Standard',
        price: Number(item.variant.price || 0),
        inventory_count: Number(item.variant.inventory_count || 0),
        is_available: item.variant.is_available !== false,
      },
    });
  }
  return clean;
}

function migrateLegacyCartStorage(rawLegacy: string): PersistedStorageEnvelope | null {
  try {
    const parsed = JSON.parse(rawLegacy) as {
      state?: {
        items?: Array<{ variant?: { id?: string }; quantity?: number }>;
        cartLines?: Array<{ variant_id?: string; quantity?: number }>;
        wishlist?: unknown[];
      };
    };
    const state = parsed?.state;
    if (!state || typeof state !== 'object') return null;

    const lineMap = new Map<string, number>();
    if (Array.isArray(state.cartLines)) {
      for (const l of state.cartLines) {
        if (typeof l?.variant_id === 'string' && l.variant_id.trim()) {
          const qty = Math.min(MAX_CART_LINE_QTY, Math.max(1, Math.floor(Number(l.quantity || 1))));
          lineMap.set(l.variant_id, Math.min(MAX_CART_LINE_QTY, (lineMap.get(l.variant_id) ?? 0) + qty));
        }
      }
    }
    if (Array.isArray(state.items)) {
      for (const item of state.items) {
        const vid = item?.variant?.id;
        if (typeof vid === 'string' && vid.trim()) {
          const qty = Math.min(MAX_CART_LINE_QTY, Math.max(1, Math.floor(Number(item.quantity || 1))));
          lineMap.set(vid, Math.min(MAX_CART_LINE_QTY, (lineMap.get(vid) ?? 0) + qty));
        }
      }
    }

    const cartLines: PersistedCartLine[] = Array.from(lineMap.entries()).map(
      ([variant_id, quantity]) => ({ variant_id, quantity }),
    );
    const wishlist = Array.isArray(state.wishlist) ? sanitizePersistedWishlist(state.wishlist) : [];

    return {
      state: { cartLines, wishlist },
      version: CART_STORAGE_VERSION,
    };
  } catch {
    return null;
  }
}

const versionedStorage: StateStorage = {
  getItem: (name: string): string | null => {
    if (typeof window === 'undefined') return null;
    try {
      const currentRaw = localStorage.getItem(name);
      if (currentRaw) {
        const parsed = JSON.parse(currentRaw) as { state?: unknown; version?: number };
        const validated = persistedCartStateSchema.safeParse(parsed?.state ?? {});
        if (validated.success) {
          const envelope: PersistedStorageEnvelope = {
            state: {
              cartLines: validated.data.cartLines,
              wishlist: sanitizePersistedWishlist(validated.data.wishlist),
            },
            version: CART_STORAGE_VERSION,
          };
          return JSON.stringify(envelope);
        }
      }

      const legacyRaw = localStorage.getItem(LEGACY_CART_STORAGE_KEY);
      if (legacyRaw) {
        const migrated = migrateLegacyCartStorage(legacyRaw);
        if (migrated) {
          const serialized = JSON.stringify(migrated);
          localStorage.setItem(name, serialized);
          localStorage.removeItem(LEGACY_CART_STORAGE_KEY);
          return serialized;
        }
      }

      return null;
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): void => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(name, value);
    } catch {
      try {
        const parsed = JSON.parse(value) as PersistedStorageEnvelope;
        localStorage.setItem(
          name,
          JSON.stringify({
            state: { cartLines: parsed?.state?.cartLines ?? [], wishlist: [] },
            version: CART_STORAGE_VERSION,
          }),
        );
      } catch (err) {
        console.error('[cartStore] Failed to persist cart state:', err);
      }
    }
  },
  removeItem: (name: string): void => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(name);
    } catch {
      // Ignore storage removal errors
    }
  },
};

function announceWarnings(warnings: StockWarning[], priceChanges: PriceChangeNotice[]): void {
  const lowOrAdjusted = warnings.find(
    (w) => w.type === 'low_stock' || w.type === 'adjusted' || w.type === 'out_of_stock',
  );
  if (lowOrAdjusted) {
    announcePolite(lowOrAdjusted.message);
    return;
  }
  if (priceChanges.length > 0) {
    announcePolite(priceChanges[0].message);
  }
}

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      cartLines: [],
      items: [],
      wishlist: [],
      serverCartLoaded: false,
      isSyncingCart: false,
      stockWarnings: [],
      priceChanges: [],

      applyServerCart: (payload: ServerCartPayload) => {
        const hydratedItems: CartItem[] = payload.items.map((item) => ({
          id: item.id,
          product: item.product,
          variant: item.variant,
          quantity: item.quantity,
        }));
        set({
          cartLines: payload.cartLines,
          items: hydratedItems,
          serverCartLoaded: true,
          isSyncingCart: false,
          stockWarnings: payload.stockWarnings,
          priceChanges: payload.priceChanges,
        });
        announceWarnings(payload.stockWarnings, payload.priceChanges);
      },

      syncWithServer: async () => {
        if (typeof window === 'undefined') return;
        const { cartLines, items, isSyncingCart } = get();
        if (isSyncingCart) return;

        set({ isSyncingCart: true });
        try {
          const expectedPrices: Record<string, number> = {};
          for (const item of items) {
            if (item.variant?.id && Number.isFinite(item.variant.price)) {
              expectedPrices[item.variant.id] = item.variant.price;
            }
          }

          const hasLocalLines = cartLines.length > 0;
          const res = await fetch('/api/cart', {
            method: hasLocalLines ? 'POST' : 'GET',
            headers: hasLocalLines ? { 'Content-Type': 'application/json' } : undefined,
            body: hasLocalLines
              ? JSON.stringify({ lines: cartLines, expectedPrices })
              : undefined,
          });
          const json = (await res.json()) as {
            success?: boolean;
            data?: ServerCartPayload;
          };

          if (res.ok && json.success && json.data) {
            get().applyServerCart(json.data);
          } else {
            set({ serverCartLoaded: true, isSyncingCart: false });
          }
        } catch {
          set({ serverCartLoaded: true, isSyncingCart: false });
        }
      },

      addItem: (product, variant, quantity = 1) => {
        try {
          if (!product?.id || !variant?.id) return false;

          const maxStock = Number.isFinite(Number(variant.inventory_count))
            ? Math.max(0, Math.floor(Number(variant.inventory_count)))
            : 0;
          const cap = Math.min(MAX_CART_LINE_QTY, maxStock);
          const requestedQty = Number.isFinite(Number(quantity)) ? Math.floor(Number(quantity)) : 0;

          if (!variant.is_available || cap < 1 || requestedQty < 1 || requestedQty > cap) {
            announcePolite(`Sorry, ${product.name} is out of stock.`);
            return false;
          }

          const items = get().items;
          const existingItem = items.find(
            (item) =>
              item.product.id === product.id &&
              (item.variant.id === variant.id || item.variant.size === variant.size),
          );

          let nextItems: CartItem[];
          if (existingItem) {
            if (existingItem.quantity >= cap) {
              announcePolite(`Only ${maxStock} left for ${product.name}.`);
              return false;
            }
            const nextQty = Math.min(existingItem.quantity + requestedQty, cap);
            nextItems = items.map((item) =>
              item.id === existingItem.id ? { ...item, quantity: nextQty } : item,
            );
          } else {
            nextItems = [
              ...items,
              {
                id: `${product.id}-${variant.id}`,
                product,
                variant,
                quantity: Math.min(requestedQty, cap),
              },
            ];
          }

          const nextLines: PersistedCartLine[] = nextItems.map((i) => ({
            variant_id: i.variant.id,
            quantity: Math.min(MAX_CART_LINE_QTY, Math.max(1, i.quantity)),
          }));

          set({ cartLines: nextLines, items: nextItems });

          const updatedCount = nextItems.reduce((sum, i) => sum + (i.quantity || 0), 0);
          const lowThreshold = variant.low_stock_threshold ?? 5;
          const lowStockSuffix =
            maxStock > 0 && maxStock <= lowThreshold ? ` Only ${maxStock} left.` : '';
          announcePolite(
            `Added ${product.name} to cart. Cart now has ${updatedCount} ${updatedCount === 1 ? 'item' : 'items'}.${lowStockSuffix}`,
          );

          if (typeof window !== 'undefined' && UUID_REGEX.test(variant.id)) {
            void fetch('/api/cart', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                variantId: variant.id,
                quantity: requestedQty,
                expectedPrice: variant.price,
              }),
            })
              .then((res) => res.json())
              .then((json: { success?: boolean; data?: ServerCartPayload }) => {
                if (json?.success && json.data) {
                  get().applyServerCart(json.data);
                }
              })
              .catch(() => {
                // Keep optimistic local lines intact offline
              });
          }

          return true;
        } catch (error) {
          console.error('Error adding item to cart:', error);
          return false;
        }
      },

      removeItem: (itemId) => {
        try {
          if (!itemId) return;
          const target = get().items.find((item) => item.id === itemId);
          const remaining = get().items.filter((item) => item.id !== itemId);
          const targetVariantId = target?.variant?.id;
          const nextLines = targetVariantId
            ? get().cartLines.filter((l) => l.variant_id !== targetVariantId)
            : remaining.map((i) => ({ variant_id: i.variant.id, quantity: i.quantity }));

          set({ cartLines: nextLines, items: remaining });

          const updatedCount = remaining.reduce((sum, i) => sum + (i.quantity || 0), 0);
          announcePolite(
            target
              ? `Removed ${target.product.name} from cart. Cart now has ${updatedCount} ${updatedCount === 1 ? 'item' : 'items'}.`
              : `Removed item from cart. Cart now has ${updatedCount} ${updatedCount === 1 ? 'item' : 'items'}.`,
          );

          if (typeof window !== 'undefined' && targetVariantId && UUID_REGEX.test(targetVariantId)) {
            void fetch(`/api/cart?variantId=${encodeURIComponent(targetVariantId)}`, {
              method: 'DELETE',
            })
              .then((res) => res.json())
              .then((json: { success?: boolean; data?: ServerCartPayload }) => {
                if (json?.success && json.data) {
                  get().applyServerCart(json.data);
                }
              })
              .catch(() => {
                // Ignore background sync failure
              });
          }
        } catch (error) {
          console.error('Error removing item from cart:', error);
        }
      },

      updateQuantity: (itemId, quantity) => {
        try {
          if (!itemId || typeof quantity !== 'number') return false;

          const item = get().items.find((i) => i.id === itemId);
          const maxStock =
            item?.variant && Number.isFinite(Number(item.variant.inventory_count))
              ? Math.max(0, Math.floor(Number(item.variant.inventory_count)))
              : 0;
          const cap = Math.min(MAX_CART_LINE_QTY, maxStock);
          const validQuantity = Number.isFinite(quantity) ? Math.floor(quantity) : 0;

          if (validQuantity < 1 || maxStock < 1) {
            get().removeItem(itemId);
            return true;
          }

          if (item && validQuantity > cap) {
            announcePolite(
              maxStock < MAX_CART_LINE_QTY
                ? `Only ${maxStock} left for ${item.product.name}.`
                : `Maximum ${MAX_CART_LINE_QTY} units per item allowed.`,
            );
            return false;
          }

          const nextItems = get().items.map((i) =>
            i.id === itemId ? { ...i, quantity: validQuantity } : i,
          );
          const nextLines = nextItems.map((i) => ({
            variant_id: i.variant.id,
            quantity: Math.min(MAX_CART_LINE_QTY, Math.max(1, i.quantity)),
          }));

          set({ cartLines: nextLines, items: nextItems });

          if (item) {
            const threshold = item.variant.low_stock_threshold ?? 5;
            const lowSuffix =
              maxStock > 0 && maxStock <= threshold ? ` Only ${maxStock} left.` : '';
            announcePolite(`Updated ${item.product.name} quantity to ${validQuantity}.${lowSuffix}`);

            if (typeof window !== 'undefined' && UUID_REGEX.test(item.variant.id)) {
              void fetch('/api/cart', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  variantId: item.variant.id,
                  quantity: validQuantity,
                  expectedPrice: item.variant.price,
                }),
              })
                .then((res) => res.json())
                .then((json: { success?: boolean; data?: ServerCartPayload }) => {
                  if (json?.success && json.data) {
                    get().applyServerCart(json.data);
                  }
                })
                .catch(() => {
                  // Keep optimistic local lines intact
                });
            }
          }

          return true;
        } catch (error) {
          console.error('Error updating quantity:', error);
          return false;
        }
      },

      clearCart: () => {
        try {
          set({
            cartLines: [],
            items: [],
            stockWarnings: [],
            priceChanges: [],
          });
          if (typeof window !== 'undefined') {
            void fetch('/api/cart?clear=true', { method: 'DELETE' }).catch(() => {
              // Ignore clear sync errors
            });
          }
        } catch (error) {
          console.error('Error clearing cart:', error);
        }
      },

      getItemCount: () => {
        try {
          const items = get().items;
          if (items.length > 0) {
            return items.reduce((total, item) => total + (item.quantity || 0), 0);
          }
          return get().cartLines.reduce((total, line) => total + (line.quantity || 0), 0);
        } catch {
          return 0;
        }
      },

      getSubtotal: () => {
        try {
          return Math.max(
            0,
            get().items.reduce((total, item) => {
              const itemPrice = item.variant?.price || item.product?.base_price || 0;
              const itemQuantity = item.quantity || 0;
              return total + itemPrice * itemQuantity;
            }, 0),
          );
        } catch {
          return 0;
        }
      },

      getShipping: () => {
        try {
          const subtotal = get().getSubtotal();
          return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_COST;
        } catch {
          return STANDARD_SHIPPING_COST;
        }
      },

      getTax: () => 0,

      getTotalPrice: () => {
        try {
          const subtotal = get().getSubtotal();
          const shipping = get().getShipping();
          return Math.round((subtotal + shipping) * 100) / 100;
        } catch {
          return 0;
        }
      },

      validateItem: (itemId) => {
        try {
          const item = get().items.find((i) => i.id === itemId);
          if (!item) return false;
          return item.variant.is_available && item.variant.inventory_count > 0;
        } catch {
          return false;
        }
      },

      getCartItems: () => get().items || [],

      isEmpty: () => get().items.length === 0 && get().cartLines.length === 0,

      addToWishlist: (product, variant) => {
        try {
          if (!product?.id || !variant?.id) return false;

          const wishlist = get().wishlist;
          const existingItem = wishlist.find(
            (item) =>
              item.product.id === product.id &&
              (item.variant.id === variant.id || item.variant.size === variant.size),
          );

          if (existingItem) return false;

          const newWishlistItem: WishlistItem = {
            id: `${product.id}-${variant.id}`,
            product,
            variant,
            addedAt: new Date().toISOString(),
          };

          set({ wishlist: [...wishlist, newWishlistItem] });
          announcePolite(`Added ${product.name} to wishlist.`);
          return true;
        } catch (error) {
          console.error('Error adding item to wishlist:', error);
          return false;
        }
      },

      removeFromWishlist: (itemId) => {
        try {
          if (!itemId) return;
          const target = get().wishlist.find((item) => item.id === itemId);
          set({ wishlist: get().wishlist.filter((item) => item.id !== itemId) });
          announcePolite(
            target
              ? `Removed ${target.product.name} from wishlist.`
              : 'Removed item from wishlist.',
          );
        } catch (error) {
          console.error('Error removing item from wishlist:', error);
        }
      },

      getWishlistCount: () => get().wishlist.length,

      getWishlistItems: () => get().wishlist || [],

      isInWishlist: (productId, variantId) => {
        if (!productId || !variantId) return false;
        return get().wishlist.some(
          (item) => item.product.id === productId && item.variant.id === variantId,
        );
      },

      clearWishlist: () => {
        set({ wishlist: [] });
      },
    }),
    {
      name: CART_STORAGE_KEY,
      storage: createJSONStorage(() => versionedStorage),
      // Persist ONLY compact { variant_id, quantity } cart lines (never product snapshots or prices)
      // alongside wishlist entries.
      partialize: (state) => ({
        cartLines: (state.cartLines || []).map((line) => ({
          variant_id: line.variant_id,
          quantity: Math.min(MAX_CART_LINE_QTY, Math.max(1, Math.floor(line.quantity || 1))),
        })),
        wishlist: sanitizePersistedWishlist(state.wishlist || []),
      }),
      version: CART_STORAGE_VERSION,
      onRehydrateStorage: () => (state) => {
        if (state && state.cartLines.length > 0) {
          void state.syncWithServer();
        } else if (state) {
          useCartStore.setState({ serverCartLoaded: true });
        }
      },
    },
  ),
);

export { CART_CONSTANTS };
