import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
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

test.describe('P17 Forms & Double Opt-In Newsletter', () => {
  const cleanupContactEmails: string[] = [];
  const cleanupSubscriberEmails: string[] = [];

  test.afterAll(async () => {
    if (!admin) return;
    if (cleanupContactEmails.length > 0) {
      await admin.from('contact_messages').delete().in('email', cleanupContactEmails);
    }
    if (cleanupSubscriberEmails.length > 0) {
      await admin.from('newsletter_subscribers').delete().in('email', cleanupSubscriberEmails);
    }
  });

  test('/contact validates input, announces errors & success via live region, submits message, and passes axe', async ({
    page,
  }) => {
    const testEmail = `e2e-contact-${Date.now()}@example.com`;
    cleanupContactEmails.push(testEmail);

    await page.goto('/contact');
    const main = page.locator('main#main');

    // Validation error announced cleanly
    await main.getByRole('button', { name: 'Send message' }).click();
    await expect(main.getByRole('alert')).toBeVisible();
    await expect(page.locator('#a11y-live-announcer')).not.toHaveText('');

    // Valid submission
    await main.locator('input[name="name"]').fill('Hira Siddiqui');
    await main.locator('input[name="email"]').fill(testEmail);
    await main.locator('input[name="phone"]').fill('03001234567');
    await main.locator('textarea[name="comment"]').fill('Checking cleanser delivery timeline for Karachi.');
    await main.getByRole('button', { name: 'Send message' }).click();

    await expect(main.getByRole('status')).toContainText(/Thank you for your message/i);
    await expect(page.locator('#a11y-live-announcer')).toContainText(/Thank you for your message/i);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });

  test('/newsletter enforces consent, renders confirmation/unsubscribe statuses, and announces via live region', async ({
    page,
  }) => {
    const testEmail = `e2e-nl-${Date.now()}@example.com`;
    cleanupSubscriberEmails.push(testEmail);

    await page.goto('/newsletter');
    const main = page.locator('main#main');

    // Submit without consent checked -> announces consent error
    await main.locator('input[name="email"]').fill(testEmail);
    await main.getByRole('button', { name: 'Subscribe' }).click();
    await expect(main.getByRole('alert')).toContainText(/consent/i);
    await expect(page.locator('#a11y-live-announcer')).toContainText(/consent/i);

    // Check consent and subscribe cleanly
    await main.locator('input[name="consent"]').check();
    await main.getByRole('button', { name: 'Subscribe' }).click();
    await expect(main.getByRole('status')).toBeVisible();
    await expect(page.locator('#a11y-live-announcer')).toContainText(/confirm|subscription/i);

    // Callback status states render cleanly
    await page.goto('/newsletter?status=confirmed');
    await expect(main.getByRole('status')).toContainText(/confirmed/i);

    await page.goto('/newsletter?status=unsubscribed');
    await expect(main.getByRole('status')).toContainText(/unsubscribed/i);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axeResults.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  });
});
