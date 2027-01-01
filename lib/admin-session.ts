const SESSION_COOKIE = 'admin_auth';
const SESSION_LIFETIME_SECONDS = 60 * 60 * 24;
const encoder = new TextEncoder();

function sessionSecret(): string {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret || secret.length < 32) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required to sign admin sessions.');
  }
  return secret;
}

async function importSigningKey(): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(sessionSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(value: string): Uint8Array | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;

  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

export async function createAdminSessionToken(): Promise<string> {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS;
  const payload = encoder.encode(`mivessora-admin:${expiresAt}`);
  const signature = await globalThis.crypto.subtle.sign(
    'HMAC',
    await importSigningKey(),
    payload,
  );

  return `${expiresAt}.${bytesToHex(new Uint8Array(signature))}`;
}

export async function isValidAdminSession(token: string | undefined): Promise<boolean> {
  if (!token) return false;

  const [expiresAtText, signatureHex, extra] = token.split('.');
  if (!expiresAtText || !signatureHex || extra !== undefined || !/^\d+$/.test(expiresAtText)) {
    return false;
  }

  const expiresAt = Number(expiresAtText);
  const now = Math.floor(Date.now() / 1000);
  if (
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= now ||
    expiresAt > now + SESSION_LIFETIME_SECONDS
  ) {
    return false;
  }

  const signature = hexToBytes(signatureHex);
  if (!signature) return false;
  const signatureBuffer = new ArrayBuffer(signature.length);
  new Uint8Array(signatureBuffer).set(signature);

  try {
    return await globalThis.crypto.subtle.verify(
      'HMAC',
      await importSigningKey(),
      signatureBuffer,
      encoder.encode(`mivessora-admin:${expiresAt}`),
    );
  } catch {
    return false;
  }
}

export { SESSION_COOKIE, SESSION_LIFETIME_SECONDS };