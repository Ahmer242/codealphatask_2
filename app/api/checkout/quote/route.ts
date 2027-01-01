import { NextRequest, NextResponse } from 'next/server';
import { checkoutQuoteBodySchema } from '@/lib/checkout/contract';
import { calculateAuthoritativeCheckoutQuote } from '@/lib/checkout/quote';

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid quote request payload.' },
      { status: 400 },
    );
  }

  const parsed = checkoutQuoteBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Invalid checkout quote data.' },
      { status: 400 },
    );
  }

  const result = await calculateAuthoritativeCheckoutQuote({
    items: parsed.data.items,
    city: parsed.data.city,
    paymentMethod: parsed.data.payment_method,
    couponCode: parsed.data.coupon_code,
  });

  if (!result.ok) {
    return NextResponse.json(
      { success: false, error: result.error },
      { status: result.status },
    );
  }

  return NextResponse.json({
    success: true,
    data: result.data.quote,
  });
}
