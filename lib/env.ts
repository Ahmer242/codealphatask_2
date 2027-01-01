import { z } from '@/lib/zod-csp';
import {
  publicEnvSchema,
  serverEnvSchema,
  validateEnv as validateRawEnv,
} from '@/lib/env-schema.mjs';

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export { publicEnvSchema, serverEnvSchema };

export function validateEnv(
  rawEnv: Record<string, string | undefined> = process.env,
  options: { includeServer?: boolean } = {},
): { publicEnv: PublicEnv; serverEnv?: ServerEnv } {
  return validateRawEnv(rawEnv, options) as { publicEnv: PublicEnv; serverEnv?: ServerEnv };
}

let cachedPublicEnv: PublicEnv | null = null;
let cachedServerEnv: ServerEnv | null = null;

export function getPublicEnv(): PublicEnv {
  if (cachedPublicEnv) return cachedPublicEnv;
  const parsed = validateEnv(process.env, { includeServer: false });
  cachedPublicEnv = parsed.publicEnv;
  return cachedPublicEnv;
}

export function getServerEnv(): ServerEnv {
  if (typeof window !== 'undefined') {
    throw new Error('getServerEnv() must never be imported or called in browser bundles.');
  }
  if (cachedServerEnv) return cachedServerEnv;
  const parsed = validateEnv(process.env, { includeServer: true });
  if (!parsed.serverEnv) {
    throw new Error('Server environment validation did not return serverEnv.');
  }
  cachedServerEnv = parsed.serverEnv;
  return cachedServerEnv;
}
