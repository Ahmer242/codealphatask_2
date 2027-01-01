import { NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase/server';
import { sanitizeOrderImageSnapshots } from '@/lib/supabase/product-images';

const ORDER_TOKEN_PATTERN = /^[a-f0-9]{32,128}$/i;

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const cleanToken = (token ?? '').trim();
  if (!ORDER_TOKEN_PATTERN.test(cleanToken)) {
    return NextResponse.json({ success: false, error: 'Invalid order token' }, { status: 400 });
  }

  const service = getServiceSupabase();

  const { data: order, error } = await service
    .from('orders')
    .select(
      `
      id,
      order_number,
      order_token,
      status,
      payment_status,
      payment_method,
      subtotal,
      shipping,
      cod_fee,
      tax,
      discount,
      total,
      currency,
      shipping_address,
      coupon_code,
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
    .eq('order_token', cleanToken)
    .maybeSingle();

  if (error || !order) {
    return NextResponse.json(
      { success: false, error: 'Order not found' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const { data: history } = await service
    .from('order_status_history')
    .select('id, from_status, to_status, reason, created_at')
    .eq('order_id', order.id)
    .order('created_at', { ascending: true });

  return NextResponse.json(
    {
      success: true,
      data: {
        ...(sanitizeOrderImageSnapshots(order) as Record<string, unknown>),
        status_history: Array.isArray(history) ? history : [],
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
