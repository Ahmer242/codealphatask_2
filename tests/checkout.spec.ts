import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

function loadEnv() {
  for (const filename of ['.env.local', '.env']) {
    const envPath = path.join(process.cwd(), filename);
    if (!fs.existsSync(envPath)) continue;
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx <= 0) continue;
      const k = trimmed.slice(0, idx).trim();
      let v = trimmed.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

loadEnv();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin =
  supabaseUrl && serviceKey
    ? createClient(supabaseUrl, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

test.describe('P16 Multi-step Pakistan Checkout & Orders', () => {
  let tempProductId: string | null = null;
  let tempVariantId: string | null = null;
  let tempSlug: string = '';

  test.beforeAll(async () => {
    if (!admin) throw new Error('Supabase credentials missing for checkout Playwright setup.');
    const stamp = Date.now();
    tempSlug = `p16-e2e-${stamp}-${crypto.randomUUID().slice(0, 6)}`;
    const { data: prod, error: prodErr } = await admin
      .from('products')
      .insert({
        name: `P16 E2E Botanical Gel ${stamp}`,
        slug: tempSlug,
        description: 'Temporary E2E product for P16 checkout flow verification.',
        brand: 'Mivessora',
        category: 'Cleansers',
        base_price: 1200,
        is_active: true,
      })
      .select('id')
      .single();
    if (prodErr || !prod) throw new Error(prodErr?.message || 'Temp product insert failed');
    tempProductId = prod.id;

    let varRes = await admin
      .from('product_variants')
      .insert({
        product_id: tempProductId,
        sku: `P16-E2E-${stamp}`,
        size: '50ml',
        price: 1200,
        inventory_count: 5,
        stock_quantity: 5,
        is_available: true,
      })
      .select('id')
      .single();

    if (varRes.error && (varRes.error.code === '42703' || varRes.error.code === 'PGRST204')) {
      varRes = await admin
        .from('product_variants')
        .insert({
          product_id: tempProductId,
          sku: `P16-E2E-${stamp}`,
          size: '50ml',
          price: 1200,
          inventory_count: 5,
          is_available: true,
        })
        .select('id')
        .single();
    }
    if (varRes.error || !varRes.data) throw new Error(varRes.error?.message || 'Temp variant insert failed');
    tempVariantId = varRes.data.id;
  });

  test.afterAll(async () => {
    if (!admin) return;
    if (tempVariantId) {
      const { data: orderItems } = await admin
        .from('order_items')
        .select('order_id')
        .eq('variant_id', tempVariantId);
      const orderIds = [...new Set((orderItems ?? []).map((oi) => oi.order_id).filter(Boolean))];
      await admin.from('inventory_movements').delete().eq('variant_id', tempVariantId).then(() => {}, () => {});
      await admin.from('order_items').delete().eq('variant_id', tempVariantId);
      if (orderIds.length > 0) {
        await admin.from('orders').delete().in('id', orderIds);
      }
      await admin.from('product_variants').delete().eq('id', tempVariantId);
    }
    if (tempProductId) {
      await admin.from('products').delete().eq('id', tempProductId);
    }
  });

  test('supports Information -> Shipping -> Payment -> Review stepper, Pakistan phone validation, draft persistence, back-editing, and guest COD order placement', async ({
    page,
  }) => {
    // Seed cart cleanly via v4 localStorage with the temporary E2E variant.
    await page.addInitScript((variantId) => {
      if (!window.localStorage.getItem('mivessora-cart-v4')) {
        window.localStorage.setItem(
          'mivessora-cart-v4',
          JSON.stringify({
            state: {
              cartLines: [{ variant_id: variantId, quantity: 1 }],
              wishlist: [],
            },
            version: 4,
          }),
        );
      }
    }, tempVariantId!);

    // Step 1: Information
    await page.goto('/checkout');
    await expect(page.locator('nav[aria-label="Checkout progress"] [aria-current="step"]')).toContainText('1. Information');
    await expect(page.getByRole('heading', { level: 2, name: /1\. Contact & Delivery Information/i })).toBeVisible();

    await page.locator('main#main').getByLabel(/^Email/i).fill('guest-e2e@example.com');
    await page.getByLabel('First Name').fill('Zainab');
    await page.getByLabel('Last Name').fill('Raza');
    await page.getByLabel('Phone (PK Mobile Number)').fill('12345');
    await page.getByLabel('Street Address / House #').fill('House 44, Gulberg III');

    await page.getByRole('button', { name: 'Continue to Shipping' }).click();
    await expect(page.getByText(/Valid PK phone required/i)).toBeVisible();

    await page.getByLabel('Phone (PK Mobile Number)').fill('03001234567');
    await page.getByRole('button', { name: 'Continue to Shipping' }).click();

    // Step 2: Shipping (URL, stepper, focus moves to heading, city dropdown)
    await expect(page).toHaveURL(/\/checkout\/shipping$/);
    const shippingHeading = page.getByRole('heading', { level: 2, name: /2\. Shipping Method/i });
    await expect(shippingHeading).toBeFocused();
    await expect(page.locator('nav[aria-label="Checkout progress"] [aria-current="step"]')).toContainText('2. Shipping');

    await page.getByLabel(/City/i).selectOption('Lahore');
    await expect(page.getByText('Rs.250.00').first()).toBeVisible();
    await page.getByRole('button', { name: 'Continue to Payment' }).click();

    // Step 3: Payment
    await expect(page).toHaveURL(/\/checkout\/payment$/);
    await expect(page.getByRole('heading', { level: 2, name: /3\. Payment Method/i })).toBeFocused();
    await expect(page.getByRole('radio', { name: /Cash on Delivery \(COD\)/i })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: 'Review Order' }).click();

    // Step 4: Review & persisted draft across reload + back-editing
    await expect(page).toHaveURL(/\/checkout\/review$/);
    await expect(page.getByRole('heading', { level: 2, name: /4\. Review & Confirm Order/i })).toBeFocused();
    await page.reload();
    await expect(page.getByText(/Zainab Raza/)).toBeVisible();
    await expect(page.getByText(/Lahore/).first()).toBeVisible();

    // Back-edit Shipping city from Lahore to Islamabad
    await page.getByRole('button', { name: 'Edit' }).nth(1).click();
    await expect(page).toHaveURL(/\/checkout\/shipping$/);
    await page.getByLabel(/City/i).selectOption('Islamabad');
    await page.getByRole('button', { name: 'Continue to Payment' }).click();
    await page.getByRole('button', { name: 'Review Order' }).click();
    await expect(page.getByText(/Islamabad/).first()).toBeVisible();

    // Submit COD order
    await page.getByRole('button', { name: /Place Order/i }).click();
    await expect(page).toHaveURL(/\/(order\/[a-f0-9]+|order-confirmation)$/i, { timeout: 15_000 });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Confirm inventory dropped cleanly from 5 to 4 in Supabase
    const { data: variantAfter } = await admin!
      .from('product_variants')
      .select('inventory_count')
      .eq('id', tempVariantId!)
      .single();
    expect(Number(variantAfter?.inventory_count)).toBe(4);
  });

  test('authenticated user can sign in, complete COD checkout, and see order saved under their user_id', async ({
    page,
  }) => {
    const email = `e2e-buyer-${Date.now()}@example.com`;
    const password = `BuyE2e!${crypto.randomUUID().slice(0, 10)}`;
    let userId: string | null = null;

    try {
      const created = await admin!.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'E2E Buyer' },
      });
      userId = created.data.user?.id ?? null;
      if (!userId) throw new Error('Unable to create temporary buyer');

      await admin!.from('profiles').upsert({
        id: userId,
        email,
        full_name: 'E2E Buyer',
      });

      await page.goto(`/login?next=${encodeURIComponent(`/products/${tempSlug}`)}`);
      const main = page.locator('main#main');
      await main.getByLabel(/email address/i).fill(email);
      await page.locator('#login-password').fill(password);
      await main.getByRole('button', { name: /sign in/i }).click();
      await expect(page).toHaveURL(new RegExp(`/products/${tempSlug}$`), { timeout: 15_000 });

      // Add temp product through browser and proceed to checkout
      await page.getByRole('button', { name: /add to cart/i }).click();
      await expect(page.locator('#a11y-live-announcer')).toContainText(/added .* to cart/i);
      await page.goto('/checkout');

      await main.getByLabel(/^Email/i).fill(email);
      await page.getByLabel('First Name').fill('E2E');
      await page.getByLabel('Last Name').fill('Buyer');
      await page.getByLabel('Phone (PK Mobile Number)').fill('03009876543');
      await page.getByLabel('Street Address / House #').fill('House 88, F-7 Markaz');
      await page.getByRole('button', { name: 'Continue to Shipping' }).click();

      await page.getByLabel(/City/i).selectOption('Islamabad');
      await page.getByRole('button', { name: 'Continue to Payment' }).click();
      await page.getByRole('button', { name: 'Review Order' }).click();
      await page.getByRole('button', { name: /Place Order/i }).click();

      await expect(page).toHaveURL(/\/(order\/[a-f0-9]+|order-confirmation)$/i, { timeout: 15_000 });

      const { data: userOrders } = await admin!
        .from('orders')
        .select('id, user_id')
        .eq('user_id', userId);
      expect((userOrders ?? []).length).toBe(1);

      const { data: variantAfter } = await admin!
        .from('product_variants')
        .select('inventory_count')
        .eq('id', tempVariantId!)
        .single();
      expect(Number(variantAfter?.inventory_count)).toBe(3);
    } finally {
      if (userId) {
        const { data: ordersToClean } = await admin!
          .from('orders')
          .select('id')
          .eq('user_id', userId);
        const ids = (ordersToClean ?? []).map((o) => o.id);
        if (ids.length > 0) {
          await admin!.from('order_items').delete().in('order_id', ids);
          await admin!.from('orders').delete().in('id', ids);
        }
        await admin!.auth.admin.deleteUser(userId);
      }
    }
  });
});
