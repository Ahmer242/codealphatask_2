import { test, expect } from '@playwright/test';

const FASHWASH_VARIANT_ID = '0e4cf78b-5848-471d-8cce-5895b117b2f2';

test.describe('Cart persistence, server pricing, stock warnings, and cron lock (P15)', () => {
  test('migrates legacy cart-storage into versioned mivessora-cart-v4 with only variant_id + quantity and server pricing', async ({
    page,
  }) => {
    await page.addInitScript((variantId) => {
      if (!window.localStorage.getItem('mivessora-cart-v4')) {
        window.localStorage.setItem(
          'cart-storage',
          JSON.stringify({
            state: {
              items: [
                {
                  id: `legacy-${variantId}`,
                  product: {
                    id: '337b8c1b-d65b-4a8e-9091-1f83a131c839',
                    name: 'Tampered Client Name',
                    slug: 'fashwash',
                    base_price: 1,
                    is_active: true,
                    brand: 'Mivessora',
                    category: 'Cleansers',
                    description: '',
                  },
                  variant: {
                    id: variantId,
                    product_id: '337b8c1b-d65b-4a8e-9091-1f83a131c839',
                    sku: 'TAMPER',
                    size: '50ml',
                    price: 1,
                    inventory_count: 100,
                    is_available: true,
                  },
                  quantity: 2,
                },
              ],
              wishlist: [],
            },
            version: 3,
          }),
        );
      }
    }, FASHWASH_VARIANT_ID);

    await page.goto('/cart');

    // Wait for server hydration to render real FashWash item and Rs.1,200.00 subtotal (2 x Rs.600.00).
    await expect(page.getByRole('heading', { level: 1, name: 'Shopping Cart' })).toBeVisible();
    await expect(page.getByText('FashWash')).toBeVisible();
    await expect(page.getByText('Rs.1,200.00').first()).toBeVisible();

    const storageAudit = await page.evaluate(() => ({
      legacy: window.localStorage.getItem('cart-storage'),
      v4Raw: window.localStorage.getItem('mivessora-cart-v4'),
    }));

    expect(storageAudit.legacy).toBeNull();
    expect(storageAudit.v4Raw).toBeTruthy();

    const parsed = JSON.parse(storageAudit.v4Raw!);
    expect(parsed.version).toBe(4);
    expect(Array.isArray(parsed.state.cartLines)).toBe(true);
    expect(parsed.state.cartLines).toEqual([
      { variant_id: FASHWASH_VARIANT_ID, quantity: 2 },
    ]);
    expect(parsed.state.items).toBeUndefined();
  });

  test('/api/cart enforces guest HttpOnly cookie, quantity 1..10 cap, and clean delete', async ({
    request,
  }) => {
    const addRes = await request.post('/api/cart', {
      data: { variantId: FASHWASH_VARIANT_ID, quantity: 2, expectedPrice: 1 },
    });
    expect(addRes.status()).toBe(200);
    const setCookieHeader = addRes.headers()['set-cookie'] ?? '';
    expect(setCookieHeader).toContain('mivessora_cart_sid=');
    expect(setCookieHeader.toLowerCase()).toContain('httponly');

    const addJson = await addRes.json();
    expect(addJson.success).toBe(true);
    expect(addJson.data.itemCount).toBe(2);
    expect(addJson.data.subtotal).toBe(1200);
    expect(Array.isArray(addJson.data.priceChanges)).toBe(true);
    expect(addJson.data.priceChanges.length).toBe(1);

    const maxValidRes = await request.patch('/api/cart', {
      data: { variantId: FASHWASH_VARIANT_ID, quantity: 10 },
    });
    expect(maxValidRes.status()).toBe(200);
    const maxValidJson = await maxValidRes.json();
    expect(maxValidJson.data.itemCount).toBe(10);
    expect(maxValidJson.data.subtotal).toBe(6000);

    const overLimitRes = await request.patch('/api/cart', {
      data: { variantId: FASHWASH_VARIANT_ID, quantity: 11 },
    });
    expect(overLimitRes.status()).toBe(400);

    const deleteRes = await request.delete(`/api/cart?variantId=${FASHWASH_VARIANT_ID}`);
    expect(deleteRes.status()).toBe(200);
    const deleteJson = await deleteRes.json();
    expect(deleteJson.data.itemCount).toBe(0);
    expect(deleteJson.data.subtotal).toBe(0);
  });

  test('displays low-stock "Only N left" badge and announces via polite live region', async ({
    page,
  }) => {
    await page.addInitScript((variantId) => {
      window.localStorage.setItem(
        'mivessora-cart-v4',
        JSON.stringify({
          state: {
            cartLines: [{ variant_id: variantId, quantity: 3 }],
            wishlist: [],
          },
          version: 4,
        }),
      );
    }, FASHWASH_VARIANT_ID);

    await page.route('**/api/cart', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: {
            cartLines: [{ variant_id: FASHWASH_VARIANT_ID, quantity: 3 }],
            items: [
              {
                id: `337b8c1b-d65b-4a8e-9091-1f83a131c839-${FASHWASH_VARIANT_ID}`,
                quantity: 3,
                unitPrice: 600,
                lineSubtotal: 1800,
                lowStockMessage: 'Only 3 left for FashWash.',
                product: {
                  id: '337b8c1b-d65b-4a8e-9091-1f83a131c839',
                  name: 'FashWash',
                  slug: 'fashwash',
                  brand: 'Mivessora',
                  category: 'Cleansers',
                  description: '',
                  base_price: 600,
                  is_active: true,
                  images: [],
                },
                variant: {
                  id: FASHWASH_VARIANT_ID,
                  product_id: '337b8c1b-d65b-4a8e-9091-1f83a131c839',
                  sku: 'FW-01',
                  size: '100ml',
                  price: 600,
                  inventory_count: 3,
                  low_stock_threshold: 5,
                  is_available: true,
                },
              },
            ],
            subtotal: 1800,
            shipping: 250,
            total: 2050,
            itemCount: 3,
            stockWarnings: [
              {
                variantId: FASHWASH_VARIANT_ID,
                productName: 'FashWash',
                type: 'low_stock',
                availableStock: 3,
                requestedQuantity: 3,
                message: 'Only 3 left for FashWash.',
              },
            ],
            priceChanges: [],
          },
        }),
      });
    });

    await page.goto('/cart');

    await expect(page.getByText('Only 3 left').first()).toBeVisible();
    await expect(page.locator('#a11y-live-announcer')).toContainText('Only 3 left for FashWash.');
    await expect(page.getByRole('button', { name: /Increase quantity of FashWash/i }).first()).toBeDisabled();
  });

  test('/api/cron/expire-carts rejects unauthenticated callers', async ({ request }) => {
    const noAuth = await request.get('/api/cron/expire-carts');
    expect([401, 503]).toContain(noAuth.status());

    const wrongAuth = await request.get('/api/cron/expire-carts', {
      headers: { authorization: 'Bearer wrong-secret-token' },
    });
    expect([401, 503]).toContain(wrongAuth.status());
  });
});
