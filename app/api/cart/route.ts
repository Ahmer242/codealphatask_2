import { NextRequest, NextResponse } from 'next/server';
import {
  addCartItemBodySchema,
  MAX_CART_LINE_QTY,
  syncCartBodySchema,
  updateCartItemBodySchema,
  uuidSchema,
  type PersistedCartLine,
} from '@/lib/cart-contract';
import {
  attachGuestCartCookie,
  hydrateAndRecalculateCart,
  persistDbCartLines,
  readDbCartLines,
  resolveCartIdentity,
} from '@/lib/cart-server';

function withOptionalGuestCookie(
  payload: unknown,
  rawGuestToken: string | null,
  shouldSet: boolean,
  status = 200,
) {
  const response = NextResponse.json({ success: true, data: payload }, { status });
  if (shouldSet && rawGuestToken) {
    attachGuestCartCookie(response, rawGuestToken);
  }
  return response;
}

export async function GET() {
  try {
    const identity = await resolveCartIdentity({ createGuestIfMissing: true });
    const { cartId, lines, migrationPending } = await readDbCartLines(identity);
    const payload = await hydrateAndRecalculateCart(lines);

    if (!migrationPending || identity.mode === 'user') {
      await persistDbCartLines(identity, cartId, payload.cartLines, payload.items);
    }

    return withOptionalGuestCookie(
      payload,
      identity.guestRawToken,
      identity.shouldSetGuestCookie,
    );
  } catch (err) {
    console.error('[GET /api/cart]', err);
    return NextResponse.json(
      { success: false, error: 'Failed to load shopping cart.' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid cart request payload.' },
      { status: 400 },
    );
  }

  // Support syncing localStorage cartLines when client reconciles on load or adding a single item.
  const syncParsed = syncCartBodySchema.safeParse(rawBody);
  if (syncParsed.success && 'lines' in (rawBody as object)) {
    try {
      const identity = await resolveCartIdentity({ createGuestIfMissing: true });
      const { cartId, lines: existingDbLines } = await readDbCartLines(identity);

      const effectiveLines =
        existingDbLines.length > 0 ? existingDbLines : syncParsed.data.lines;
      const payload = await hydrateAndRecalculateCart(
        effectiveLines,
        syncParsed.data.expectedPrices,
      );
      await persistDbCartLines(identity, cartId, payload.cartLines, payload.items);

      return withOptionalGuestCookie(
        payload,
        identity.guestRawToken,
        identity.shouldSetGuestCookie,
      );
    } catch (err) {
      console.error('[POST /api/cart sync]', err);
      return NextResponse.json(
        { success: false, error: 'Failed to synchronize cart.' },
        { status: 500 },
      );
    }
  }

  const parsed = addCartItemBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Invalid cart item.' },
      { status: 400 },
    );
  }

  try {
    const identity = await resolveCartIdentity({ createGuestIfMissing: true });
    const { cartId, lines } = await readDbCartLines(identity);

    const existingIndex = lines.findIndex((l) => l.variant_id === parsed.data.variantId);
    const nextLines: PersistedCartLine[] = [...lines];
    if (existingIndex >= 0) {
      nextLines[existingIndex] = {
        variant_id: parsed.data.variantId,
        quantity: Math.min(
          MAX_CART_LINE_QTY,
          nextLines[existingIndex].quantity + parsed.data.quantity,
        ),
      };
    } else {
      nextLines.push({
        variant_id: parsed.data.variantId,
        quantity: parsed.data.quantity,
      });
    }

    const expectedPrices =
      parsed.data.expectedPrice !== undefined
        ? { [parsed.data.variantId]: parsed.data.expectedPrice }
        : undefined;
    const payload = await hydrateAndRecalculateCart(nextLines, expectedPrices);
    await persistDbCartLines(identity, cartId, payload.cartLines, payload.items);

    return withOptionalGuestCookie(
      payload,
      identity.guestRawToken,
      identity.shouldSetGuestCookie,
    );
  } catch (err) {
    console.error('[POST /api/cart]', err);
    return NextResponse.json(
      { success: false, error: 'Failed to add item to cart.' },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid cart update payload.' },
      { status: 400 },
    );
  }

  const parsed = updateCartItemBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Invalid quantity.' },
      { status: 400 },
    );
  }

  try {
    const identity = await resolveCartIdentity({ createGuestIfMissing: true });
    const { cartId, lines } = await readDbCartLines(identity);

    let nextLines: PersistedCartLine[];
    if (parsed.data.quantity === 0) {
      nextLines = lines.filter((l) => l.variant_id !== parsed.data.variantId);
    } else {
      const exists = lines.some((l) => l.variant_id === parsed.data.variantId);
      nextLines = exists
        ? lines.map((l) =>
            l.variant_id === parsed.data.variantId
              ? { ...l, quantity: parsed.data.quantity }
              : l,
          )
        : [...lines, { variant_id: parsed.data.variantId, quantity: parsed.data.quantity }];
    }

    const expectedPrices =
      parsed.data.expectedPrice !== undefined
        ? { [parsed.data.variantId]: parsed.data.expectedPrice }
        : undefined;
    const payload = await hydrateAndRecalculateCart(nextLines, expectedPrices);
    await persistDbCartLines(identity, cartId, payload.cartLines, payload.items);

    return withOptionalGuestCookie(
      payload,
      identity.guestRawToken,
      identity.shouldSetGuestCookie,
    );
  } catch (err) {
    console.error('[PATCH /api/cart]', err);
    return NextResponse.json(
      { success: false, error: 'Failed to update cart quantity.' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  let variantId: string | null = request.nextUrl.searchParams.get('variantId');
  if (!variantId) {
    try {
      const body = (await request.json()) as { variantId?: unknown };
      if (typeof body?.variantId === 'string') variantId = body.variantId;
    } catch {
      // Allow clearing full cart when neither query nor body variantId is supplied? Keep strict variantId or clear=true.
    }
  }

  const clearAll = request.nextUrl.searchParams.get('clear') === 'true';

  if (!clearAll) {
    const parsedId = uuidSchema.safeParse(variantId);
    if (!parsedId.success) {
      return NextResponse.json(
        { success: false, error: 'A valid variantId is required.' },
        { status: 400 },
      );
    }
    variantId = parsedId.data;
  }

  try {
    const identity = await resolveCartIdentity({ createGuestIfMissing: false });
    const { cartId, lines } = await readDbCartLines(identity);

    const nextLines = clearAll
      ? []
      : lines.filter((l) => l.variant_id !== variantId);

    const payload = await hydrateAndRecalculateCart(nextLines);
    await persistDbCartLines(identity, cartId, payload.cartLines, payload.items);

    return withOptionalGuestCookie(
      payload,
      identity.guestRawToken,
      identity.shouldSetGuestCookie,
    );
  } catch (err) {
    console.error('[DELETE /api/cart]', err);
    return NextResponse.json(
      { success: false, error: 'Failed to remove item from cart.' },
      { status: 500 },
    );
  }
}
