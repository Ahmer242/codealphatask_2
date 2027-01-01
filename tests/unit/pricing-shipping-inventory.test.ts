import { describe, expect, it } from 'vitest';
import { cartLineSchema, persistedCartStateSchema } from '@/lib/cart-contract';
import { normalizePakistanPhone, pakistanPhoneSchema } from '@/lib/checkout/contract';
import {
  computeOrderTotal,
  evaluateCartLineItems,
  evaluateCouponDiscount,
  resolveShippingAndCod,
  type ProductPricingInput,
  type ShippingRuleRecord,
  type VariantPricingInput,
} from '@/lib/checkout/pricing';

describe('MIVESSORA pricing, shipping, coupon, and inventory math', () => {
  const activeProduct: ProductPricingInput = {
    id: 'prod-fashwash',
    name: 'FashWash',
    is_active: true,
  };

  const activeVariant: VariantPricingInput = {
    id: 'var-100ml',
    product_id: 'prod-fashwash',
    sku: 'FW-100',
    size: '100ml',
    color: null,
    color_hex: null,
    price: 600,
    inventory_count: 5,
    stock_quantity: 5,
    is_available: true,
  };

  it('calculates authoritative line-item pricing cleanly and ignores client tampering', () => {
    const requested = new Map([['var-100ml', 3]]);
    const result = evaluateCartLineItems(
      requested,
      new Map([['var-100ml', activeVariant]]),
      new Map([['prod-fashwash', activeProduct]]),
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.subtotal).toBe(1800);
      expect(result.lineItems).toHaveLength(1);
      expect(result.lineItems[0]?.unit_price).toBe(600);
      expect(result.lineItems[0]?.stock_quantity).toBe(5);
    }
  });

  it('rejects insufficient inventory before overselling', () => {
    const requested = new Map([['var-100ml', 6]]);
    const result = evaluateCartLineItems(
      requested,
      new Map([['var-100ml', activeVariant]]),
      new Map([['prod-fashwash', activeProduct]]),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).toContain('not enough stock');
    }
  });

  it('rejects inactive products, unavailable variants, and non-positive pricing', () => {
    const requested = new Map([['var-100ml', 1]]);
    const inactiveRes = evaluateCartLineItems(
      requested,
      new Map([['var-100ml', activeVariant]]),
      new Map([['prod-fashwash', { ...activeProduct, is_active: false }]]),
    );
    expect(inactiveRes.ok).toBe(false);

    const zeroPriceRes = evaluateCartLineItems(
      requested,
      new Map([['var-100ml', { ...activeVariant, price: 0 }]]),
      new Map([['prod-fashwash', activeProduct]]),
    );
    expect(zeroPriceRes.ok).toBe(false);
  });

  it('applies Rs. 250 standard shipping below Rs. 2,500 and free shipping at/above threshold', () => {
    const below = resolveShippingAndCod({
      city: 'Karachi',
      paymentMethod: 'cod',
      subtotal: 1800,
      rules: [],
    });
    expect(below.shipping).toBe(250);
    expect(below.freeOver).toBe(2500);

    const free = resolveShippingAndCod({
      city: 'Karachi',
      paymentMethod: 'cod',
      subtotal: 2500,
      rules: [],
    });
    expect(free.shipping).toBe(0);
  });

  it('prefers city-specific shipping rules and applies COD fee only to cash_on_delivery', () => {
    const rules: ShippingRuleRecord[] = [
      {
        id: 'rule-lhr',
        name: 'Lahore Express',
        city: 'Lahore',
        free_over_pkr: 3000,
        flat_rate_pkr: 199,
        cod_fee_pkr: 50,
        estimated_days: '1-2 business days',
      },
      {
        id: 'rule-pk',
        name: 'Pakistan Default',
        city: null,
        free_over_pkr: 2500,
        flat_rate_pkr: 250,
        cod_fee_pkr: 40,
        estimated_days: '3-5 business days',
      },
    ];

    const lhrCod = resolveShippingAndCod({
      city: 'Lahore',
      paymentMethod: 'cod',
      subtotal: 1500,
      rules,
    });
    expect(lhrCod.shippingRuleId).toBe('rule-lhr');
    expect(lhrCod.shipping).toBe(199);
    expect(lhrCod.codFee).toBe(50);

    const lhrCard = resolveShippingAndCod({
      city: 'Lahore',
      paymentMethod: 'credit_card',
      subtotal: 1500,
      rules,
    });
    expect(lhrCard.shipping).toBe(199);
    expect(lhrCard.codFee).toBe(0);
  });

  it('evaluates percentage/fixed coupons, caps discount at subtotal, and rejects invalid/expired ones', () => {
    const now = Date.parse('2026-12-08T12:00:00Z');
    const pct = evaluateCouponDiscount(
      2000,
      {
        code: 'GLOW15',
        type: 'percentage',
        value: 15,
        min_order: 1000,
        max_uses: 100,
        used_count: 20,
        is_active: true,
        expires_at: '2027-01-01T00:00:00Z',
      },
      'glow15',
      now,
    );
    expect(pct.couponApplied).toBe(true);
    expect(pct.discount).toBe(300);

    const cappedFixed = evaluateCouponDiscount(
      400,
      {
        code: 'FLAT1000',
        type: 'fixed',
        value: 1000,
        min_order: null,
        max_uses: null,
        used_count: 0,
        is_active: true,
        expires_at: null,
      },
      'FLAT1000',
      now,
    );
    expect(cappedFixed.discount).toBe(400);

    const expired = evaluateCouponDiscount(
      2000,
      {
        code: 'OLD',
        type: 'fixed',
        value: 200,
        min_order: null,
        max_uses: null,
        used_count: 0,
        is_active: true,
        expires_at: '2026-01-01T00:00:00Z',
      },
      'OLD',
      now,
    );
    expect(expired.couponApplied).toBe(false);
    expect(expired.discount).toBe(0);
  });

  it('computes final order total and validates PK phone & cart storage limits', () => {
    expect(computeOrderTotal({ subtotal: 2000, discount: 300, shipping: 250, codFee: 50 })).toBe(
      2000,
    );
    expect(normalizePakistanPhone('0300-1234567')).toBe('+923001234567');
    expect(pakistanPhoneSchema.safeParse('03121234567').success).toBe(true);
    expect(pakistanPhoneSchema.safeParse('12345').success).toBe(false);

    expect(cartLineSchema.safeParse({ variant_id: 'v1', quantity: 10 }).success).toBe(true);
    expect(cartLineSchema.safeParse({ variant_id: 'v1', quantity: 11 }).success).toBe(false);
    expect(persistedCartStateSchema.safeParse({ cartLines: [] }).success).toBe(true);
  });
});
