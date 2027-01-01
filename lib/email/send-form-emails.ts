import 'server-only';

import { Resend } from 'resend';
import { escapeHtml } from '@/lib/email/order-types';
import { absoluteSiteUrl } from '@/lib/site-url';

const OWNER_EMAIL = 'mivessora@gmail.com';
const RESEND_SANDBOX_FROM = 'onboarding@resend.dev';

function getResendClient(): Resend | null {
  const key = process.env.RESEND_API_KEY?.trim();
  return key ? new Resend(key) : null;
}

function getFromAddress(): string {
  return (process.env.RESEND_FROM_EMAIL || RESEND_SANDBOX_FROM).trim();
}

function buildAbsoluteOrPath(pathname: string): string {
  try {
    return absoluteSiteUrl(pathname);
  } catch {
    return pathname;
  }
}

export async function sendContactOwnerNotification(params: {
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  message: string;
}): Promise<{ delivered: boolean }> {
  const resend = getResendClient();
  if (!resend) return { delivered: false };

  const from = getFromAddress();
  if (!from.includes('@') || from.toLowerCase().endsWith('@gmail.com')) {
    return { delivered: false };
  }

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;color:#171717">
      <h2>New MIVESSORA Contact Message</h2>
      <p><strong>Name:</strong> ${escapeHtml(params.name)}</p>
      <p><strong>Email:</strong> ${escapeHtml(params.email)}</p>
      ${params.phone ? `<p><strong>Phone:</strong> ${escapeHtml(params.phone)}</p>` : ''}
      ${params.subject ? `<p><strong>Subject:</strong> ${escapeHtml(params.subject)}</p>` : ''}
      <hr />
      <p>${escapeHtml(params.message).replace(/\n/g, '<br/>')}</p>
    </div>`;

  try {
    const { error } = await resend.emails.send({
      from,
      to: OWNER_EMAIL,
      replyTo: params.email,
      subject: `New contact message from ${params.name}`,
      html,
    });
    return { delivered: !error };
  } catch {
    return { delivered: false };
  }
}

export async function sendNewsletterDoubleOptInEmail(params: {
  email: string;
  confirmToken: string;
  unsubscribeToken: string;
  consentText: string;
}): Promise<{ delivered: boolean; confirmUrl: string; unsubscribeUrl: string }> {
  const confirmUrl = buildAbsoluteOrPath(`/api/newsletter/confirm?token=${params.confirmToken}`);
  const unsubscribeUrl = buildAbsoluteOrPath(
    `/api/newsletter/unsubscribe?token=${params.unsubscribeToken}`,
  );

  const resend = getResendClient();
  if (!resend) {
    return { delivered: false, confirmUrl, unsubscribeUrl };
  }

  const from = getFromAddress();
  const isSandbox = from.toLowerCase() === RESEND_SANDBOX_FROM;
  if (
    !from.includes('@') ||
    from.toLowerCase().endsWith('@gmail.com') ||
    (isSandbox && params.email.toLowerCase() !== OWNER_EMAIL.toLowerCase())
  ) {
    return { delivered: false, confirmUrl, unsubscribeUrl };
  }

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#171717">
      <h1>Confirm your MIVESSORA newsletter subscription</h1>
      <p>Please confirm that you want to receive MIVESSORA skincare updates and offers at ${escapeHtml(params.email)}.</p>
      <p style="margin:24px 0">
        <a href="${escapeHtml(confirmUrl)}" style="display:inline-block;padding:12px 22px;background:#0a2540;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">
          Confirm Subscription
        </a>
      </p>
      <p style="font-size:13px;color:#525252">Recorded consent: ${escapeHtml(params.consentText)}</p>
      <hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb" />
      <p style="font-size:12px;color:#525252">
        Didn&apos;t request this email or want to opt out?
        <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a> anytime.
      </p>
    </div>`;

  try {
    const { error } = await resend.emails.send({
      from,
      to: params.email,
      replyTo: OWNER_EMAIL,
      subject: 'Confirm your MIVESSORA newsletter subscription',
      html,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    return { delivered: !error, confirmUrl, unsubscribeUrl };
  } catch {
    return { delivered: false, confirmUrl, unsubscribeUrl };
  }
}

export async function sendNewsletterConfirmedEmail(params: {
  email: string;
  unsubscribeToken: string;
}): Promise<{ delivered: boolean }> {
  const unsubscribeUrl = buildAbsoluteOrPath(
    `/api/newsletter/unsubscribe?token=${params.unsubscribeToken}`,
  );
  const shopUrl = buildAbsoluteOrPath('/products');

  const resend = getResendClient();
  if (!resend) return { delivered: false };

  const from = getFromAddress();
  const isSandbox = from.toLowerCase() === RESEND_SANDBOX_FROM;
  if (
    !from.includes('@') ||
    from.toLowerCase().endsWith('@gmail.com') ||
    (isSandbox && params.email.toLowerCase() !== OWNER_EMAIL.toLowerCase())
  ) {
    return { delivered: false };
  }

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#171717">
      <h1>You are subscribed to MIVESSORA</h1>
      <p>Thank you for confirming your subscription. You will now receive MIVESSORA skincare updates and seasonal offers.</p>
      <p style="margin:24px 0">
        <a href="${escapeHtml(shopUrl)}" style="display:inline-block;padding:12px 22px;background:#0a2540;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">
          Explore Skincare
        </a>
      </p>
      <hr style="margin:24px 0;border:none;border-top:1px solid #e5e7eb" />
      <p style="font-size:12px;color:#525252">
        No longer want these emails? <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a>.
      </p>
    </div>`;

  try {
    const { error } = await resend.emails.send({
      from,
      to: params.email,
      replyTo: OWNER_EMAIL,
      subject: 'Welcome to the MIVESSORA newsletter',
      html,
      headers: {
        'List-Unsubscribe': `<${unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    return { delivered: !error };
  } catch {
    return { delivered: false };
  }
}
