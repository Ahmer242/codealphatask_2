import 'server-only';

import type { CheckoutQuoteBreakdown, PaymentMethod } from '@/lib/checkout/contract';
import {
  computeOrderTotal,
  evaluateCartLineItems,
  evaluateCouponDiscount,
  resolveShippingAndCod,
  type EvaluatedLineItem,
} from '@/lib/checkout/pricing';
import { listPaymentProviderOptions } from '@/lib/payments/provider';
import { getServiceSupabase } from '@/lib/supabase/server';

export interface QuoteItemInput {
  variant_id: string;
  quantity: number;
}

export type CalculatedLineItem = EvaluatedLineItem;

export interface AuthoritativeQuoteResult {
  quote: CheckoutQuoteBreakdown;
  lineItems: CalculatedLineItem[];
  shippingRuleId: string | null;
}

export async function calculateAuthoritativeCheckoutQuote(params: {
  items: QuoteItemInput[];
  city?: string;
  paymentMethod?: PaymentMethod;
  couponCode?: string;
}): Promise<
  | { ok: true; data: AuthoritativeQuoteResult }
  | { ok: false; status: number; error: string }
> {
  const service = getServiceSupabase();
  const requestedByVariant = new Map<string, number>();
  for (const item of params.items) {
    requestedByVariant.set(
      item.variant_id,
      (requestedByVariant.get(item.variant_id) ?? 0) + item.quantity,
    );
  }

  const variantIds = [...requestedByVariant.keys()];
  const { data: variants, error: variantsError } = await service
    .from('product_variants')
    .select('id, product_id, sku, size, color, color_hex, price, inventory_count, stock_quantity, is_available')
    .in('id', variantIds);

  if (variantsError) {
    const missingStockColumn =
      variantsError.code === '42703' ||
      variantsError.code === 'PGRST204' ||
      (variantsError.message ?? '').includes('stock_quantity');

    if (!missingStockColumn) {
      return { ok: false, status: 500, error: 'Unable to validate cart items.' };
    }
  }

  let effectiveVariants = variants;
  if (!effectiveVariants && variantsError) {
    const fallbackRes = await service
      .from('product_variants')
      .select('id, product_id, sku, size, color, color_hex, price, inventory_count, is_available')
      .in('id', variantIds);
    if (fallbackRes.error) {
      return { ok: false, status: 500, error: 'Unable to validate cart items.' };
    }
    effectiveVariants = (fallbackRes.data ?? []).map((row) => ({
      ...row,
      stock_quantity: row.inventory_count,
    }));
  }

  if (!effectiveVariants || effectiveVariants.length !== variantIds.length) {
    return { ok: false, status: 409, error: 'One or more items in your cart are unavailable.' };
  }

  const productIds = [...new Set(effectiveVariants.map((v) => v.product_id))];
  const { data: products, error: productsError } = await service
    .from('products')
    .select('id, name, is_active')
    .in('id', productIds);

  if (productsError) {
    return { ok: false, status: 500, error: 'Unable to validate cart products.' };
  }

  const productById = new Map((products ?? []).map((p) => [p.id, p]));
  const variantById = new Map(effectiveVariants.map((v) => [v.id, v]));

  const evaluatedLines = evaluateCartLineItems(requestedByVariant, variantById, productById);
  if (!evaluatedLines.ok) {
    return evaluatedLines;
  }

  const { subtotal, lineItems } = evaluatedLines;

  const { data: rules, error: rulesError } = await service
    .from('shipping_rules')
    .select('id, name, city, free_over_pkr, flat_rate_pkr, cod_fee_pkr, estimated_days, priority')
    .eq('is_active', true)
    .order('priority', { ascending: true });

  const method = params.paymentMethod ?? 'cod';
  const shippingCalc = resolveShippingAndCod({
    city: params.city,
    paymentMethod: method,
    subtotal,
    rules: !rulesError && Array.isArray(rules) ? rules : [],
  });

  // Coupon validation (read-only during quote; incremented inside create_order)
  const rawCoupon = params.couponCode?.trim().toUpperCase() || '';
  let couponRow = null;
  if (rawCoupon) {
    const { data } = await service
      .from('coupons')
      .select('id, code, type, value, min_order, max_uses, used_count, is_active, expires_at')
      .ilike('code', rawCoupon)
      .maybeSingle();
    couponRow = data ?? null;
  }

  const couponCalc = evaluateCouponDiscount(subtotal, couponRow, rawCoupon);
  const total = computeOrderTotal({
    subtotal,
    discount: couponCalc.discount,
    shipping: shippingCalc.shipping,
    codFee: shippingCalc.codFee,
  });

  return {
    ok: true,
    data: {
      shippingRuleId: shippingCalc.shippingRuleId,
      lineItems,
      quote: {
        subtotal,
        discount: couponCalc.discount,
        shipping: shippingCalc.shipping,
        codFee: shippingCalc.codFee,
        total,
        freeShippingThreshold: shippingCalc.freeOver,
        estimatedDelivery: shippingCalc.estimatedDelivery,
        shippingRuleName: shippingCalc.shippingRuleName,
        couponCode: couponCalc.appliedCode,
        couponApplied: couponCalc.couponApplied,
        couponMessage: couponCalc.couponMessage,
        paymentMethods: listPaymentProviderOptions(shippingCalc.ruleCodFee),
      },
    },
  };
}
