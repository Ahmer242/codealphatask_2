import * as crypto from 'node:crypto';

/**
 * Verifies the Safepay webhook signature using constant-time comparison.
 */
export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.SAFEPAY_WEBHOOK_SECRET || '';

  if (!secret || !signature) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac('sha512', secret)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(signature);
  const expectedBuf = Buffer.from(expectedSignature);
  if (sigBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(sigBuf, expectedBuf);
}
