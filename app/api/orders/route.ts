import { NextResponse } from 'next/server';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  buildStoreWhatsAppHref,
  createOrderRequestSchema,
  normalizePakistanPhone,
} from '@/lib/checkout/contract';
import { calculateAuthoritativeCheckoutQuote } from '@/lib/checkout/quote';
import { resolveCartIdentity, markActiveCartConverted } from '@/lib/cart-server';
import { getVerifiedAdminUser } from '@/lib/admin-auth';
import { sendOrderEmails } from '@/lib/email/send-order-emails';
import { getPaymentProvider } from '@/lib/payments/provider';
import { absoluteSiteUrl } from '@/lib/site-url';
import {
  getProductImagePublicUrl,
  sanitizeOrderImageSnapshots,
} from '@/lib/supabase/product-images';
import { getServiceSupabase, createClient } from '@/lib/supabase/server';

interface StockLineInput {
  variant_id: string;
  quantity: number;
}

const PRE_MIGRATION_IDEMPOTENCY_CACHE = new Map<
  string,
  { expiresAt: number; payload: Record<string, unknown> }
>();
const PRE_MIGRATION_INFLIGHT_LOCKS = new Map<string, Promise<Record<string, unknown> | null>>();

function isMissingRpcOrColumn(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === '42883' ||
    error.code === 'PGRST202' ||
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    (error.message ?? '').includes('Could not find the function') ||
    (error.message ?? '').includes('does not exist')
  );
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength)
    : '';
}

function buildOrderStatusUrl(token: string | null | undefined): string | null {
  if (!token) return null;
  try {
    return absoluteSiteUrl(`/order/${token}`);
  } catch {
    return `/order/${token}`;
  }
}

async function restoreInventoryFallback(
  serviceSupabase: ReturnType<typeof getServiceSupabase>,
  lines: StockLineInput[],
): Promise<void> {
  for (const line of lines) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const { data: current } = await serviceSupabase
        .from('product_variants')
        .select('inventory_count')
        .eq('id', line.variant_id)
        .single();
      if (!current) break;
      const curCount = Number(current.inventory_count ?? 0);
      const nextCount = curCount + line.quantity;
      const { data: updated } = await serviceSupabase
        .from('product_variants')
        .update({
          inventory_count: nextCount,
          is_available: nextCount > 0,
          updated_at: new Date().toISOString(),
        })
        .eq('id', line.variant_id)
        .eq('inventory_count', curCount)
        .select('id')
        .maybeSingle();
      if (updated) break;
    }
  }
}

async function consumeInventoryAtomically(
  serviceSupabase: ReturnType<typeof getServiceSupabase>,
  lines: StockLineInput[],
  reference: string,
): Promise<{ ok: true; usedRpc: boolean } | { ok: false; status: number; error: string }> {
  const { error: rpcError } = await serviceSupabase.rpc('consume_order_inventory', {
    p_items: lines,
    p_reference: reference,
  });

  if (!rpcError) {
    return { ok: true, usedRpc: true };
  }

  if (!isMissingRpcOrColumn(rpcError)) {
    const msg = rpcError.message ?? '';
    if (msg.includes('INSUFFICIENT_STOCK')) {
      return {
        ok: false,
        status: 409,
        error: 'There is not enough stock for an item in this order',
      };
    }
    return {
      ok: false,
      status: 500,
      error: 'Inventory update failed while processing order',
    };
  }

  const sorted = [...lines].sort((a, b) => a.variant_id.localeCompare(b.variant_id));
  const decremented: StockLineInput[] = [];

  for (const line of sorted) {
    let success = false;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const { data: current, error: readErr } = await serviceSupabase
        .from('product_variants')
        .select('id, inventory_count, is_available')
        .eq('id', line.variant_id)
        .single();

      if (readErr || !current || !current.is_available) {
        await restoreInventoryFallback(serviceSupabase, decremented);
        return { ok: false, status: 409, error: 'An item in this order is unavailable' };
      }

      const curCount = Number(current.inventory_count ?? 0);
      if (curCount < line.quantity) {
        await restoreInventoryFallback(serviceSupabase, decremented);
        return {
          ok: false,
          status: 409,
          error: 'There is not enough stock for an item in this order',
        };
      }

      const nextCount = curCount - line.quantity;
      const { data: updated, error: updateErr } = await serviceSupabase
        .from('product_variants')
        .update({
          inventory_count: nextCount,
          is_available: nextCount > 0,
          updated_at: new Date().toISOString(),
        })
        .eq('id', line.variant_id)
        .eq('inventory_count', curCount)
        .gte('inventory_count', line.quantity)
        .select('id')
        .maybeSingle();

      if (!updateErr && updated) {
        decremented.push(line);
        success = true;
        break;
      }
    }

    if (!success) {
      await restoreInventoryFallback(serviceSupabase, decremented);
      return {
        ok: false,
        status: 409,
        error: 'There is not enough stock for an item in this order',
      };
    }
  }

  return { ok: true, usedRpc: false };
}

async function rollbackConsumedInventory(
  serviceSupabase: ReturnType<typeof getServiceSupabase>,
  lines: StockLineInput[],
  usedRpc: boolean,
  reference: string,
): Promise<void> {
  if (usedRpc) {
    const { error } = await serviceSupabase.rpc('restore_order_inventory', {
      p_items: lines,
      p_reason: 'order_rollback',
      p_reference: reference,
    });
    if (!error) return;
  }
  await restoreInventoryFallback(serviceSupabase, lines);
}

async function checkOrderRateLimit(request: Request): Promise<boolean | null> {
  const forwardedFor =
    request.headers.get('x-vercel-forwarded-for') || request.headers.get('x-forwarded-for');
  const ipAddress =
    request.headers.get('x-real-ip') || forwardedFor?.split(',')[0]?.trim() || 'unknown';
  const hashSecret =
    process.env.ORDER_RATE_LIMIT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const ipHash = createHash('sha256').update(`${ipAddress}:${hashSecret}`).digest('hex');
  const supabase = getServiceSupabase();
  const { data, error } = await supabase.rpc('consume_order_submission_limit', {
    p_ip_hash: ipHash,
    p_window_seconds: 600,
    p_max_requests: 10,
  });

  if (error) {
    console.error('[POST /api/orders] rate limiter unavailable', { code: error.code });
    return null;
  }

  return data === true;
}

export async function GET() {
  if (!(await getVerifiedAdminUser())) {
    return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = getServiceSupabase();

  const { data, error } = await supabase
    .from('orders')
    .select(
      `
      id,
      order_number,
      user_id,
      status,
      payment_status,
      subtotal,
      shipping,
      tax,
      discount,
      total,
      currency,
      shipping_address,
      stripe_payment_intent_id,
      stripe_session_id,
      coupon_code,
      notes,
      created_at,
      updated_at,
      order_items (
        id,
        product_id,
        variant_id,
        product_name,
        product_image,
        sku,
        size,
        color,
        price,
        quantity,
        subtotal
      )
    `,
    )
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data: sanitizeOrderImageSnapshots(data) });
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 128 * 1024) {
    return NextResponse.json({ success: false, error: 'Order request is too large' }, { status: 413 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsedBody = createOrderRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsedBody.error.issues[0]?.message || 'Invalid order details',
      },
      { status: 400 },
    );
  }

  const body = parsedBody.data;
  const rawAddress = body.shipping_address;
  const shipping_address = {
    name: cleanText(rawAddress.name, 120),
    email: cleanText(rawAddress.email, 254).toLowerCase(),
    phone: normalizePakistanPhone(rawAddress.phone) ?? '',
    address_line1: cleanText(rawAddress.address_line1, 250),
    address_line2: cleanText(rawAddress.address_line2, 250),
    city: cleanText(rawAddress.city, 100),
    state: cleanText(rawAddress.state, 100),
    postal_code: cleanText(rawAddress.postal_code, 32),
    country: 'PK',
  };

  if (!shipping_address.name || !shipping_address.phone || !shipping_address.address_line1) {
    return NextResponse.json(
      { success: false, error: 'Missing required shipping address details' },
      { status: 400 },
    );
  }

  const idempotencyKey =
    cleanText(request.headers.get('x-idempotency-key') || body.idempotency_key, 100) || null;
  const paymentMethod = body.payment_method ?? 'cod';
  const couponCode = cleanText(body.coupon_code, 64) || undefined;
  const notes = cleanText(body.notes, 500) || null;

  let rateLimitPassed: boolean | null;
  try {
    rateLimitPassed = await checkOrderRateLimit(request);
  } catch {
    rateLimitPassed = null;
  }
  if (rateLimitPassed === false) {
    return NextResponse.json(
      { success: false, error: 'Too many order attempts. Please try again in a few minutes.' },
      { status: 429, headers: { 'Retry-After': '600' } },
    );
  }

  const quoteResult = await calculateAuthoritativeCheckoutQuote({
    items: body.items.map((item) => ({ variant_id: item.variant_id, quantity: item.quantity })),
    city: shipping_address.city || undefined,
    paymentMethod,
    couponCode,
  });

  if (!quoteResult.ok) {
    return NextResponse.json(
      { success: false, error: quoteResult.error },
      { status: quoteResult.status },
    );
  }

  const { quote, lineItems } = quoteResult.data;

  // Reject coupon errors cleanly before reserving stock.
  if (couponCode && !quote.couponApplied) {
    return NextResponse.json(
      { success: false, error: quote.couponMessage || 'Coupon code is invalid or unavailable.' },
      { status: 400 },
    );
  }

  // Strictly reject client-side price tampering if the caller supplied monetary fields.
  const priceMismatch = (submitted: number | undefined, authoritative: number) =>
    submitted !== undefined && Math.abs(submitted - authoritative) > 0.01;

  const lineItemByVariant = new Map(lineItems.map((l) => [l.variant_id, l]));
  const hasTamperedLinePrice = body.items.some((item) => {
    if (item.price === undefined) return false;
    const authoritative = lineItemByVariant.get(item.variant_id);
    return !authoritative || Math.abs(item.price - authoritative.unit_price) > 0.01;
  });

  if (
    hasTamperedLinePrice ||
    priceMismatch(body.subtotal, quote.subtotal) ||
    priceMismatch(body.shipping, quote.shipping) ||
    priceMismatch(body.cod_fee, quote.codFee) ||
    priceMismatch(body.discount, quote.discount) ||
    priceMismatch(body.total, quote.total)
  ) {
    return NextResponse.json(
      {
        success: false,
        error: 'Submitted pricing does not match current catalog pricing. Please refresh checkout.',
      },
      { status: 409 },
    );
  }

  const provider = getPaymentProvider(paymentMethod);
  if (!provider.enabled) {
    return NextResponse.json(
      {
        success: false,
        error: `${provider.label} is not currently enabled. Please select Cash on Delivery (COD).`,
      },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const userId = user?.id || null;
  const cartIdentity = await resolveCartIdentity({ createGuestIfMissing: false });
  const serviceSupabase = getServiceSupabase();

  // Check completed cache and active in-flight requests sharing this idempotency_key.
  if (idempotencyKey) {
    const cached = PRE_MIGRATION_IDEMPOTENCY_CACHE.get(idempotencyKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json({
        success: true,
        deduplicated: true,
        data: cached.payload,
        notifications: { ownerEmail: true, customerEmail: true },
      });
    }
    const inflight = PRE_MIGRATION_INFLIGHT_LOCKS.get(idempotencyKey);
    if (inflight) {
      const resolved = await inflight.catch(() => null);
      if (resolved) {
        return NextResponse.json({
          success: true,
          deduplicated: true,
          data: resolved,
          notifications: { ownerEmail: true, customerEmail: true },
        });
      }
    }
  }

  let resolveInflight: (value: Record<string, unknown> | null) => void = () => {};
  if (idempotencyKey) {
    const gate = new Promise<Record<string, unknown> | null>((res) => {
      resolveInflight = res;
    });
    PRE_MIGRATION_INFLIGHT_LOCKS.set(idempotencyKey, gate);
  }

  const releaseInflight = (payload: Record<string, unknown> | null) => {
    if (!idempotencyKey) return;
    if (payload) {
      PRE_MIGRATION_IDEMPOTENCY_CACHE.set(idempotencyKey, {
        expiresAt: Date.now() + 10 * 60 * 1000,
        payload,
      });
    }
    PRE_MIGRATION_INFLIGHT_LOCKS.delete(idempotencyKey);
    resolveInflight(payload);
  };

  try {

  const fallbackOrderToken = randomBytes(24).toString('hex');
  let trackerId: string | null = null;
  let paymentRedirectUrl: string | null = null;

  if (paymentMethod !== 'cod') {
    try {
      const paymentInit = await provider.initiatePayment({
        orderId: randomUUID(),
        orderNumber: '',
        orderToken: fallbackOrderToken,
        amountPkr: quote.total,
        paymentMethod,
        customerEmail: shipping_address.email,
        customerPhone: shipping_address.phone,
      });
      trackerId = paymentInit.trackerId;
      paymentRedirectUrl = paymentInit.redirectUrl;
    } catch (err) {
      return NextResponse.json(
        {
          success: false,
          error: err instanceof Error ? err.message : 'Failed to initialize payment provider',
        },
        { status: 500 },
      );
    }
  }

  // Primary atomic path: single-transaction Postgres create_order RPC (from 013_checkout_and_orders.sql).
  const rpcItems = lineItems.map((item) => ({
    variant_id: item.variant_id,
    quantity: item.quantity,
  }));

  const { data: rpcOrderData, error: rpcError } = await serviceSupabase.rpc('create_order', {
    p_user_id: userId,
    p_guest_token_hash: cartIdentity.guestTokenHash,
    p_shipping_address: shipping_address,
    p_items: rpcItems,
    p_payment_method: paymentMethod,
    p_coupon_code: couponCode || null,
    p_notes: notes,
    p_idempotency_key: idempotencyKey,
    p_tracker_id: trackerId,
  });

  if (!rpcError && rpcOrderData && typeof rpcOrderData === 'object') {
    const record = rpcOrderData as Record<string, unknown>;
    const orderToken =
      typeof record.order_token === 'string' && record.order_token
        ? record.order_token
        : fallbackOrderToken;
    const redirectUrl = paymentRedirectUrl || `/order/${orderToken}`;

    if (record.deduplicated === true) {
      const payload = { ...record, order_token: orderToken, redirectUrl };
      releaseInflight(payload);
      return NextResponse.json({
        success: true,
        deduplicated: true,
        data: payload,
        notifications: { ownerEmail: true, customerEmail: true },
      });
    }

    const orderNumber = String(record.order_number || '');
    const orderId = String(record.id || '');
    const orderStatusUrl = buildOrderStatusUrl(orderToken);
    const whatsappHref = buildStoreWhatsAppHref(orderNumber, orderToken);

    const emailResults = await sendOrderEmails({
      orderId,
      orderNumber,
      orderToken,
      orderStatusUrl,
      whatsappHref,
      createdAt: String(record.created_at || new Date().toISOString()),
      customerName: shipping_address.name,
      customerEmail: shipping_address.email,
      shippingAddress: shipping_address,
      items: lineItems.map((item) => ({
        productName: item.product_name,
        sku: item.sku || null,
        size: item.size || null,
        color: item.color || null,
        price: item.unit_price,
        quantity: item.quantity,
        subtotal: Math.round(item.unit_price * item.quantity * 100) / 100,
      })),
      subtotal: Number(record.subtotal ?? quote.subtotal),
      shipping: Number(record.shipping ?? quote.shipping),
      codFee: Number(record.cod_fee ?? quote.codFee),
      tax: 0,
      discount: Number(record.discount ?? quote.discount),
      total: Number(record.total ?? quote.total),
      paymentMethod,
      status: String(record.status || 'pending'),
    }).catch(() => []);

    const rpcPayload = { ...record, order_token: orderToken, redirectUrl };
    releaseInflight(rpcPayload);
    return NextResponse.json({
      success: true,
      deduplicated: false,
      data: rpcPayload,
      notifications: {
        ownerEmail: emailResults.find((r) => r.recipientType === 'owner')?.success ?? false,
        customerEmail: emailResults.find((r) => r.recipientType === 'customer')?.success ?? false,
      },
    });
  }

  if (rpcError && !isMissingRpcOrColumn(rpcError)) {
    releaseInflight(null);
    const msg = rpcError.message ?? '';
    if (
      msg.includes('INSUFFICIENT_STOCK') ||
      msg.includes('ITEM_UNAVAILABLE') ||
      msg.includes('INVALID_PRICE')
    ) {
      return NextResponse.json(
        { success: false, error: 'There is not enough stock for an item in this order' },
        { status: 409 },
      );
    }
    if (msg.includes('INVALID_COUPON')) {
      return NextResponse.json(
        {
          success: false,
          error: msg.split('INVALID_COUPON:')[1]?.trim() || 'Coupon code is invalid or unavailable.',
        },
        { status: 400 },
      );
    }
    console.error('[POST /api/orders] create_order RPC error:', rpcError);
    return NextResponse.json(
      { success: false, error: 'Unable to create order' },
      { status: 500 },
    );
  }

  // Fallback path if 013_checkout_and_orders.sql has not been manually applied yet.
  const reservedOrderId = randomUUID();
  const stockReservation = await consumeInventoryAtomically(
    serviceSupabase,
    rpcItems,
    `order:${reservedOrderId}`,
  );
  if (!stockReservation.ok) {
    releaseInflight(null);
    return NextResponse.json(
      { success: false, error: stockReservation.error },
      { status: stockReservation.status },
    );
  }

  const productIds = [...new Set(lineItems.map((i) => i.product_id))];
  const { data: productImages } = await serviceSupabase
    .from('product_images')
    .select('product_id, path, position, is_primary')
    .in('product_id', productIds)
    .order('is_primary', { ascending: false })
    .order('position', { ascending: true });

  const imageByProductId = new Map<string, string>();
  for (const image of productImages ?? []) {
    if (!imageByProductId.has(image.product_id) && image.path) {
      try {
        imageByProductId.set(image.product_id, getProductImagePublicUrl(image.path));
      } catch {
        // Ignore invalid image path in snapshot
      }
    }
  }

  const baseOrderPayload = {
    id: reservedOrderId,
    user_id: userId,
    status: 'pending',
    payment_status: 'pending',
    subtotal: quote.subtotal,
    shipping: quote.shipping,
    tax: 0,
    discount: quote.discount,
    total: quote.total,
    shipping_address,
    coupon_code: quote.couponCode,
    notes,
  };

  let { data: order, error: orderError } = await serviceSupabase
    .from('orders')
    .insert({
      ...baseOrderPayload,
      payment_method: paymentMethod,
      safepay_tracker_id: trackerId,
    })
    .select()
    .single();

  if (
    orderError &&
    (orderError.code === 'PGRST204' ||
      orderError.code === '42703' ||
      (orderError.message ?? '').includes('payment_method') ||
      (orderError.message ?? '').includes('safepay_tracker_id'))
  ) {
    const fallbackRes = await serviceSupabase
      .from('orders')
      .insert(baseOrderPayload)
      .select()
      .single();
    order = fallbackRes.data;
    orderError = fallbackRes.error;
  }

  if (orderError || !order) {
    await rollbackConsumedInventory(
      serviceSupabase,
      rpcItems,
      stockReservation.usedRpc,
      `order:${reservedOrderId}`,
    );
    releaseInflight(null);
    return NextResponse.json(
      { success: false, error: orderError?.message || 'Unable to create order' },
      { status: 500 },
    );
  }

  const { error: itemsError } = await serviceSupabase.from('order_items').insert(
    lineItems.map((item) => ({
      order_id: order.id,
      product_id: item.product_id,
      variant_id: item.variant_id,
      product_name: item.product_name,
      product_image: imageByProductId.get(item.product_id) ?? null,
      sku: item.sku || null,
      size: item.size || null,
      color: item.color || null,
      price: item.unit_price,
      quantity: item.quantity,
    })),
  );

  if (itemsError) {
    await serviceSupabase.from('orders').delete().eq('id', order.id);
    await rollbackConsumedInventory(
      serviceSupabase,
      rpcItems,
      stockReservation.usedRpc,
      `order:${reservedOrderId}`,
    );
    releaseInflight(null);
    return NextResponse.json({ success: false, error: itemsError.message }, { status: 500 });
  }

  await markActiveCartConverted();

  const effectiveToken =
    typeof (order as Record<string, unknown>).order_token === 'string'
      ? String((order as Record<string, unknown>).order_token)
      : fallbackOrderToken;
  const redirectUrl = paymentRedirectUrl || `/order-confirmation`;

  const responsePayload = { ...order, order_token: effectiveToken, redirectUrl };
  releaseInflight(responsePayload);

  const emailResults = await sendOrderEmails({
    orderId: order.id,
    orderNumber: order.order_number,
    orderToken: effectiveToken,
    orderStatusUrl: buildOrderStatusUrl(effectiveToken),
    whatsappHref: buildStoreWhatsAppHref(order.order_number, effectiveToken),
    createdAt: order.created_at,
    customerName: shipping_address.name,
    customerEmail: shipping_address.email,
    shippingAddress: shipping_address,
    items: lineItems.map((item) => ({
      productName: item.product_name,
      sku: item.sku || null,
      size: item.size || null,
      color: item.color || null,
      price: item.unit_price,
      quantity: item.quantity,
      subtotal: Math.round(item.unit_price * item.quantity * 100) / 100,
    })),
    subtotal: quote.subtotal,
    shipping: quote.shipping,
    codFee: quote.codFee,
    tax: 0,
    discount: quote.discount,
    total: quote.total,
    paymentMethod,
    status: order.status,
  }).catch(() => []);

  return NextResponse.json({
    success: true,
    deduplicated: false,
    data: responsePayload,
    notifications: {
      ownerEmail: emailResults.find((r) => r.recipientType === 'owner')?.success ?? false,
      customerEmail: emailResults.find((r) => r.recipientType === 'customer')?.success ?? false,
    },
  });
  } catch (err) {
    releaseInflight(null);
    console.error('[POST /api/orders] unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Unable to create order' },
      { status: 500 },
    );
  }
}
