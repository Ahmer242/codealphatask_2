import { NextRequest, NextResponse } from 'next/server';
import {
  MAX_CART_LINE_QTY,
  mergeCartBodySchema,
  type PersistedCartLine,
} from '@/lib/cart-contract';
import {
  GUEST_CART_COOKIE,
  hashGuestSessionToken,
  hydrateAndRecalculateCart,
  persistDbCartLines,
  readDbCartLines,
  resolveCartIdentity,
} from '@/lib/cart-server';
import { getServiceSupabase } from '@/lib/supabase/server';

export async function POST(request: NextRequest) {
  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid merge payload.' },
      { status: 400 },
    );
  }

  const parsed = mergeCartBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'Invalid guest cart lines.' },
      { status: 400 },
    );
  }

  try {
    const identity = await resolveCartIdentity({ createGuestIfMissing: false });
    if (identity.mode !== 'user' || !identity.userId) {
      return NextResponse.json(
        { success: false, error: 'Authentication required to merge carts.' },
        { status: 401 },
      );
    }

    const { cartId: userCartId, lines: userLines } = await readDbCartLines(identity);

    // Collect any active server guest cart rows tied to the HttpOnly guest cookie.
    const guestCookieRaw = request.cookies.get(GUEST_CART_COOKIE)?.value?.trim();
    const serverGuestLines: PersistedCartLine[] = [];
    let guestCartId: string | null = null;
    const service = getServiceSupabase();

    if (guestCookieRaw && guestCookieRaw.length >= 24) {
      const guestHash = hashGuestSessionToken(guestCookieRaw);
      const guestCartRes = await service
        .from('carts')
        .select('id')
        .eq('session_token_hash', guestHash)
        .eq('status', 'active')
        .maybeSingle();

      if (!guestCartRes.error && guestCartRes.data?.id) {
        guestCartId = guestCartRes.data.id;
        const guestItemsRes = await service
          .from('cart_items')
          .select('variant_id, quantity')
          .eq('cart_id', guestCartId);

        for (const row of guestItemsRes.data ?? []) {
          if (row.variant_id) {
            serverGuestLines.push({
              variant_id: row.variant_id,
              quantity: Math.min(MAX_CART_LINE_QTY, Math.max(1, Number(row.quantity || 1))),
            });
          }
        }
      }
    }

    // Merge userLines + serverGuestLines + client localStorage guestItems (server guest wins over duplicate fallback if cookie existed).
    const combinedMap = new Map<string, number>();
    for (const line of userLines) {
      combinedMap.set(line.variant_id, line.quantity);
    }

    const incomingGuestLines: PersistedCartLine[] =
      serverGuestLines.length > 0
        ? serverGuestLines
        : parsed.data.guestItems.map((g) => ({
            variant_id: g.variantId,
            quantity: g.quantity,
          }));

    const expectedPrices: Record<string, number> = {};
    for (const item of parsed.data.guestItems) {
      if (item.expectedPrice !== undefined) {
        expectedPrices[item.variantId] = item.expectedPrice;
      }
    }

    for (const gLine of incomingGuestLines) {
      const prev = combinedMap.get(gLine.variant_id) ?? 0;
      combinedMap.set(
        gLine.variant_id,
        Math.min(MAX_CART_LINE_QTY, prev + gLine.quantity),
      );
    }

    const mergedLines: PersistedCartLine[] = Array.from(combinedMap.entries()).map(
      ([variant_id, quantity]) => ({ variant_id, quantity }),
    );

    const payload = await hydrateAndRecalculateCart(mergedLines, expectedPrices);
    await persistDbCartLines(identity, userCartId, payload.cartLines, payload.items);

    if (guestCartId) {
      await service
        .from('carts')
        .update({ status: 'merged', updated_at: new Date().toISOString() })
        .eq('id', guestCartId);
    }

    const response = NextResponse.json({
      success: true,
      data: payload,
      mergedCount: payload.itemCount,
    });
    if (guestCookieRaw) {
      response.cookies.set(GUEST_CART_COOKIE, '', {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0,
      });
    }
    return response;
  } catch (err) {
    console.error('[POST /api/cart/merge]', err);
    return NextResponse.json(
      { success: false, error: 'Failed to merge guest cart.' },
      { status: 500 },
    );
  }
}
