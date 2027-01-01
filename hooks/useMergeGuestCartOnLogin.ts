'use client';

import { useCallback } from 'react';
import toast from 'react-hot-toast';
import type { ServerCartPayload } from '@/lib/cart-contract';
import { useCartStore } from '@/store/cartStore';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Merges the browser guest cart (and HttpOnly guest cart session cookie) into the
 * authenticated user's Supabase cart upon login/registration, surfacing any server
 * stock warnings or price changes cleanly.
 */
export function useMergeGuestCartOnLogin() {
  const cartLines = useCartStore((state) => state.cartLines);
  const items = useCartStore((state) => state.items);
  const applyServerCart = useCartStore((state) => state.applyServerCart);

  const mergeGuestCart = useCallback(async () => {
    if (typeof window === 'undefined') return { mergedCount: 0 };

    const priceByVariant = new Map<string, number>();
    for (const item of items) {
      if (item.variant?.id && Number.isFinite(item.variant.price)) {
        priceByVariant.set(item.variant.id, item.variant.price);
      }
    }

    const guestItems = cartLines
      .filter((line) => UUID_REGEX.test(line.variant_id) && line.quantity >= 1)
      .map((line) => ({
        variantId: line.variant_id,
        quantity: line.quantity,
        ...(priceByVariant.has(line.variant_id)
          ? { expectedPrice: priceByVariant.get(line.variant_id) }
          : {}),
      }));

    try {
      const res = await fetch('/api/cart/merge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guestItems }),
      });

      const json = (await res.json()) as {
        success?: boolean;
        data?: ServerCartPayload;
        mergedCount?: number;
      };

      if (res.ok && json.success && json.data) {
        applyServerCart(json.data);

        for (const notice of json.data.priceChanges) {
          toast(notice.message);
        }
        for (const warning of json.data.stockWarnings) {
          if (warning.type !== 'low_stock') {
            toast(warning.message);
          }
        }
        return { mergedCount: json.data.itemCount };
      }
    } catch {
      // Preserve local guest cart if merge request fails cleanly
    }

    return { mergedCount: cartLines.length };
  }, [applyServerCart, cartLines, items]);

  return { mergeGuestCart };
}
