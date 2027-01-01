import { customerOrderConfirmationTemplate } from './templates/customer-order-confirmation';
import { ownerNewOrderNotificationTemplate } from './templates/owner-new-order-notification';
import { OrderEmailData } from './order-types';
import { Resend } from 'resend';
import { generateOrderPdf } from '@/lib/pdf/order-pdf';

const OWNER_EMAIL = 'mivessora@gmail.com';
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_SANDBOX_FROM = 'onboarding@resend.dev';
const ALLOW_UNVERIFIED_SENDER = process.env.RESEND_ALLOW_UNVERIFIED_SENDER === 'true';
const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

type Attachment = { filename: string; content: string; contentType: string };

interface SendResult {
  recipientType: 'owner' | 'customer';
  success: boolean;
}

async function sendResendEmail(
  recipientType: 'owner' | 'customer',
  to: string,
  subject: string,
  html: string,
  attachments?: Attachment[]
): Promise<{ ok: boolean; error?: string }> {
  if (!resend) {
    return { ok: false };
  }

  const from = (process.env.RESEND_FROM_EMAIL || RESEND_SANDBOX_FROM).trim();

  if (!from || !from.includes('@')) {
    return { ok: false };
  }

  const senderDomain = from.split('@')[1]?.toLowerCase();
  const isSandboxSender = from.toLowerCase() === RESEND_SANDBOX_FROM;
  const isGmailSender = senderDomain === 'gmail.com';

  if (ALLOW_UNVERIFIED_SENDER) {
    console.warn('[order-email] Resend domain validation is disabled via RESEND_ALLOW_UNVERIFIED_SENDER=true. This should only be used for local testing because Resend may still reject the sender or recipient at the API level.');
  } else {
    if (isGmailSender) {
      return { ok: false };
    }

    // Resend's sandbox sender (onboarding@resend.dev) can ONLY deliver to the
    // account owner's own verified email. If no custom domain is configured
    // AND the recipient isn't the owner, sending will fail — surface that as
    // a real, visible error instead of silently skipping.
    if (isSandboxSender && to.toLowerCase() !== OWNER_EMAIL.toLowerCase()) {
      return { ok: false };
    }
  }

  try {
    const { data, error } = await resend.emails.send({
      from,
      to,
      subject,
      html,
      replyTo: OWNER_EMAIL,
      ...(attachments?.length ? { attachments } : {}),
    });

    if (error) {
      return { ok: false };
    }

    return { ok: true };
  } catch (error) {
    return { ok: false };
  }
}

/**
 * Generates the order PDF once and reuses it as an attachment for both the
 * owner notification and the customer confirmation email.
 */
async function buildPdfAttachment(order: OrderEmailData): Promise<Attachment[] | undefined> {
  try {
    const pdf = await generateOrderPdf(order);
    if (!pdf) {
      console.warn('[order-email] PDF generation returned an empty result; sending without attachment');
      return undefined;
    }
    return [
      {
        filename: `order-${order.orderNumber}.pdf`,
        content: pdf.toString('base64'),
        contentType: 'application/pdf',
      },
    ];
  } catch (error) {
    console.warn('[order-email] PDF generation failed; sending without attachment');
    return undefined;
  }
}

export async function sendOrderEmails(order: OrderEmailData): Promise<SendResult[]> {
  const customerEmail = order.customerEmail?.trim().toLowerCase() ?? '';
  const attachments = await buildPdfAttachment(order);

  const tasks: Array<Promise<SendResult>> = [
    (async (): Promise<SendResult> => {
      const emailResult = await sendResendEmail(
        'owner',
        OWNER_EMAIL,
        `New Order Received: ${order.orderNumber}`,
        ownerNewOrderNotificationTemplate(order),
        attachments
      );

      if (emailResult.ok) {
        return { recipientType: 'owner', success: true };
      }

      return { recipientType: 'owner', success: false };
    })(),
  ];

  if (customerEmail && EMAIL_PATTERN.test(customerEmail)) {
    tasks.push(
      (async (): Promise<SendResult> => {
        const emailResult = await sendResendEmail(
          'customer',
          customerEmail,
          `MIVESSORA order confirmation: ${order.orderNumber}`,
          customerOrderConfirmationTemplate(order),
          attachments
        );

        if (emailResult.ok) {
          return { recipientType: 'customer', success: true };
        }

        return { recipientType: 'customer', success: false };
      })()
    );
  } else if (customerEmail) {
    console.warn('[order-email] customer email failed validation; confirmation skipped');
  }

  const results = await Promise.all(tasks);

  const failures = results.filter((r) => !r.success);
  if (failures.length > 0) {
    console.error('[order-email] one or more order emails failed to send', {
      orderId: order.orderId,
      failedRecipients: failures.map((failure) => failure.recipientType),
    });
  }

  return results;
}