import type { PaymentMethod } from '@/lib/checkout/contract';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_COST } from '@/lib/constants/config';

export interface VariantPricingInput {
  id: string;
  product_id: string;
  sku: string | null;
  size: string | null;
  color: string | null;
  color_hex: string | null;
  price: number | string;
  inventory_count?: number | null;
  stock_quantity?: number | null;
  is_available: boolean | null;
}

export interface ProductPricingInput {
  id: string;
  name: string;
  is_active: boolean | null;
}

export interface EvaluatedLineItem {
  product_id: string;
  variant_id: string;
  product_name: string;
  sku: string;
  size: string;
  color: string;
  unit_price: number;
  quantity: number;
  stock_quantity: number;
}

export interface ShippingRuleRecord {
  id: string;
  name: string | null;
  city: string | null;
  free_over_pkr: number | string | null;
  flat_rate_pkr: number | string | null;
  cod_fee_pkr: number | string | null;
  estimated_days: string | null;
  priority?: number | null;
}

export interface CouponRecord {
  code: string;
  type: string;
  value: number | string;
  min_order: number | string | null;
  max_uses: number | string | null;
  used_count: number | string | null;
  is_active: boolean | null;
  expires_at: string | null;
}

export function defaultEstimateForCity(city: string | undefined): string {
  const normalized = (city ?? '').trim().toLowerCase();
  if (normalized === 'karachi') return '2-3 business days';
  if (normalized === 'lahore' || normalized === 'islamabad' || normalized === 'rawalpindi') {
    return '2-4 business days';
  }
  return '3-5 business days';
}

export function evaluateCartLineItems(
  requestedByVariant: Map<string, number>,
  variantById: Map<string, VariantPricingInput>,
  productById: Map<string, ProductPricingInput>,
):
  | { ok: true; subtotal: number; lineItems: EvaluatedLineItem[] }
  | { ok: false; status: number; error: string } {
  const lineItems: EvaluatedLineItem[] = [];
  let subtotal = 0;

  for (const [variantId, qty] of requestedByVariant.entries()) {
    if (!Number.isInteger(qty) || qty < 1) {
      return { ok: false, status: 400, error: 'Quantity must be a positive integer.' };
    }

    const variant = variantById.get(variantId);
    const product = variant ? productById.get(variant.product_id) : undefined;
    if (!variant || !product || !product.is_active || !variant.is_available) {
      return { ok: false, status: 409, error: 'An item in your order is unavailable.' };
    }

    const stock = Number(variant.stock_quantity ?? variant.inventory_count ?? 0);
    if (stock < qty) {
      return {
        ok: false,
        status: 409,
        error: `There is not enough stock for ${product.name}.`,
      };
    }

    const unitPrice = Number(variant.price);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      return { ok: false, status: 409, error: `Invalid pricing on ${product.name}.` };
    }

    subtotal += unitPrice * qty;
    lineItems.push({
      product_id: variant.product_id,
      variant_id: variant.id,
      product_name: product.name,
      sku: variant.sku ?? '',
      size: variant.size ?? 'Standard',
      color: variant.color || variant.color_hex || '',
      unit_price: unitPrice,
      quantity: qty,
      stock_quantity: stock,
    });
  }

  return {
    ok: true,
    subtotal: Math.round(subtotal * 100) / 100,
    lineItems,
  };
}

export function resolveShippingAndCod(params: {
  city?: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  rules: ShippingRuleRecord[];
}): {
  shippingRuleId: string | null;
  freeOver: number;
  flatRate: number;
  ruleCodFee: number;
  shipping: number;
  codFee: number;
  estimatedDelivery: string;
  shippingRuleName: string;
} {
  let freeOver = FREE_SHIPPING_THRESHOLD;
  let flatRate = STANDARD_SHIPPING_COST;
  let ruleCodFee = 0;
  let estimatedDelivery = defaultEstimateForCity(params.city);
  let shippingRuleName = 'Pakistan Standard Delivery';
  let shippingRuleId: string | null = null;

  if (params.rules.length > 0) {
    const cleanCity = (params.city ?? '').trim().toLowerCase();
    const matched =
      (cleanCity
        ? params.rules.find((r) => (r.city ?? '').trim().toLowerCase() === cleanCity)
        : undefined) ?? params.rules.find((r) => r.city === null);

    if (matched) {
      shippingRuleId = matched.id;
      freeOver = Number(matched.free_over_pkr ?? FREE_SHIPPING_THRESHOLD);
      flatRate = Number(matched.flat_rate_pkr ?? STANDARD_SHIPPING_COST);
      ruleCodFee = Number(matched.cod_fee_pkr ?? 0);
      estimatedDelivery = matched.estimated_days || estimatedDelivery;
      shippingRuleName = matched.name || shippingRuleName;
    }
  }

  const shipping = params.subtotal >= freeOver ? 0 : flatRate;
  const codFee = params.paymentMethod === 'cod' ? ruleCodFee : 0;

  return {
    shippingRuleId,
    freeOver,
    flatRate,
    ruleCodFee,
    shipping,
    codFee,
    estimatedDelivery,
    shippingRuleName,
  };
}

export function evaluateCouponDiscount(
  subtotal: number,
  couponRow: CouponRecord | null,
  rawCoupon: string,
  nowMs = Date.now(),
): {
  discount: number;
  couponApplied: boolean;
  appliedCode: string | null;
  couponMessage: string | null;
} {
  if (!rawCoupon.trim()) {
    return { discount: 0, couponApplied: false, appliedCode: null, couponMessage: null };
  }

  if (!couponRow || !couponRow.is_active) {
    return {
      discount: 0,
      couponApplied: false,
      appliedCode: null,
      couponMessage: 'Coupon code is invalid or inactive.',
    };
  }

  if (couponRow.expires_at && new Date(couponRow.expires_at).getTime() <= nowMs) {
    return {
      discount: 0,
      couponApplied: false,
      appliedCode: null,
      couponMessage: 'This coupon code has expired.',
    };
  }

  if (couponRow.min_order !== null && subtotal < Number(couponRow.min_order)) {
    return {
      discount: 0,
      couponApplied: false,
      appliedCode: null,
      couponMessage: `Minimum order of Rs.${Number(couponRow.min_order).toLocaleString('en-PK')} required.`,
    };
  }

  if (couponRow.max_uses !== null && Number(couponRow.used_count ?? 0) >= Number(couponRow.max_uses)) {
    return {
      discount: 0,
      couponApplied: false,
      appliedCode: null,
      couponMessage: 'This coupon has reached its usage limit.',
    };
  }

  const value = Number(couponRow.value);
  const discount =
    couponRow.type === 'percentage'
      ? Math.round(Math.min(subtotal, (subtotal * value) / 100) * 100) / 100
      : Math.round(Math.min(subtotal, value) * 100) / 100;

  return {
    discount,
    couponApplied: true,
    appliedCode: couponRow.code,
    couponMessage: `Coupon ${couponRow.code} applied (-Rs.${discount.toLocaleString('en-PK')}).`,
  };
}

export function computeOrderTotal(parts: {
  subtotal: number;
  discount: number;
  shipping: number;
  codFee: number;
}): number {
  return Math.max(
    0,
    Math.round((parts.subtotal - parts.discount + parts.shipping + parts.codFee) * 100) / 100,
  );
}
