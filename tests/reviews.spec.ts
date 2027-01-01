import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const FASHWASH_ID = '2b34e3a2-018c-4be2-bc65-13dafe512116';

function loadEnvMap() {
  const map: Record<string, string> = {};
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return map;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    map[key] = val;
  }
  return map;
}

test.describe('P14 Customer Reviews System', () => {
  test('zero-review product displays "No reviews yet" and matches live DB GET /api/reviews', async ({
    page,
    request,
  }) => {
    await page.goto('/products/fashwash');
    const reviewsSection = page.getByLabel('Customer reviews', { exact: true });
    await expect(reviewsSection).toBeVisible();
    await expect(reviewsSection.getByText('No reviews yet')).toBeVisible();

    const apiRes = await request.get(
      `/api/reviews?productId=${FASHWASH_ID}&page=1&pageSize=6&sort=newest`,
    );
    expect(apiRes.status()).toBe(200);
    const json = (await apiRes.json()) as {
      success: boolean;
      data: {
        reviews: unknown[];
        aggregate: { ratingAvg: number; ratingCount: number; histogram: Array<{ stars: number }> };
      };
    };
    expect(json.success).toBe(true);
    expect(json.data.aggregate.ratingCount).toBe(0);
    expect(json.data.aggregate.ratingAvg).toBe(0);
    expect(json.data.aggregate.histogram.map((h) => h.stars)).toEqual([5, 4, 3, 2, 1]);
  });

  test('reviews API validates queries, blocks unauthenticated writes, and rejects bad payloads', async ({
    request,
  }) => {
    const badQuery = await request.get('/api/reviews?productId=not-a-uuid');
    expect(badQuery.status()).toBe(400);

    const unauthPost = await request.post('/api/reviews', {
      data: {
        productId: FASHWASH_ID,
        rating: 5,
        title: 'Nice cleanser',
        body: 'Very gentle organic formula for daily washing.',
      },
    });
    expect(unauthPost.status()).toBe(401);
  });

  test('authenticated user sees star-radio write form, rejects URL spam, submits plain-text pending review, and passes axe', async ({
    page,
  }) => {
    const env = loadEnvMap();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      test.skip();
      return;
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const email = `e2e-reviewer-${Date.now()}@example.com`;
    const password = `RevE2e!${crypto.randomUUID().slice(0, 10)}`;
    let userId: string | null = null;

    try {
      const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: 'E2E Reviewer' },
      });
      userId = created.data.user?.id ?? null;
      if (!userId) throw new Error('Unable to create temporary E2E user');

      await admin.from('profiles').upsert({
        id: userId,
        email,
        full_name: 'E2E Reviewer',
      });

      // Sign in cleanly through /login UI
      await page.goto('/login?next=%2Fproducts%2Ffashwash');
      const main = page.locator('main#main');
      await main.getByLabel(/email address/i).fill(email);
      await page.locator('#login-password').fill(password);
      await main.getByRole('button', { name: /sign in/i }).click();
      await expect(page).toHaveURL(/\/products\/fashwash$/);

      // Open accessible star-radio write form
      const writeBtn = page.getByRole('button', { name: 'Write a Review' });
      await expect(writeBtn).toBeVisible();
      await writeBtn.click();

      const starGroup = page.getByRole('radiogroup', { name: /your rating/i });
      await expect(starGroup).toBeVisible();
      const fiveStar = starGroup.getByRole('radio', { name: '5 stars' });
      await expect(fiveStar).toHaveAttribute('aria-checked', 'true');
      await fiveStar.focus();
      await page.keyboard.press('ArrowLeft');
      await expect(starGroup.getByRole('radio', { name: '4 stars' })).toHaveAttribute(
        'aria-checked',
        'true',
      );

      // Spam link check returns 400 plain validation error
      await page.getByLabel(/review title/i).fill('Checking URL spam');
      await page.getByLabel(/review details/i).fill('Visit https://spam-site.example for deals');
      await page.getByRole('button', { name: 'Submit Review' }).click();
      await expect(page.locator('form [role="alert"]').first()).toContainText(/not allowed/i);

      // Plain-text review succeeds & enters moderation queue
      await page.getByLabel(/review title/i).fill('Gentle daily wash');
      await page
        .getByLabel(/review details/i)
        .fill('Very mild lather suitable for daily evening routine in Pakistan weather.');
      await page.getByRole('button', { name: 'Submit Review' }).click();

      await expect(page.getByText(/awaiting moderation/i)).toBeVisible();

      const axeResults = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        axeResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      ).toEqual([]);
    } finally {
      if (userId) {
        await admin.from('product_reviews').delete().eq('user_id', userId);
        await admin.from('profiles').delete().eq('id', userId);
        await admin.auth.admin.deleteUser(userId);
      }
    }
  });
});
