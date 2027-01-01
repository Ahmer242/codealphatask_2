import { z } from 'zod';

z.config({ jitless: true });

function isCleanHttpsOrigin(value) {
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === 'https:' &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash
    );
  } catch {
    return false;
  }
}

const optionalNonEmpty = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? v : undefined));

const optionalHttpsUrl = optionalNonEmpty.refine(
  (v) => v === undefined || isCleanHttpsOrigin(v) || v.startsWith('https://'),
  { message: 'Must be a valid HTTPS URL.' },
);

export const publicEnvSchema = z
  .object({
    NEXT_PUBLIC_SITE_URL: z
      .string({ error: 'NEXT_PUBLIC_SITE_URL is required.' })
      .trim()
      .min(1, 'NEXT_PUBLIC_SITE_URL is required.')
      .refine(isCleanHttpsOrigin, {
        message: 'NEXT_PUBLIC_SITE_URL must be a clean HTTPS origin (e.g. https://mivessora.com).',
      }),
    NEXT_PUBLIC_SUPABASE_URL: z
      .string({ error: 'NEXT_PUBLIC_SUPABASE_URL is required.' })
      .trim()
      .min(1, 'NEXT_PUBLIC_SUPABASE_URL is required.')
      .refine(isCleanHttpsOrigin, {
        message: 'NEXT_PUBLIC_SUPABASE_URL must be a valid HTTPS Supabase project URL.',
      }),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalNonEmpty,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmpty,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalNonEmpty,
    NEXT_PUBLIC_SENTRY_DSN: optionalHttpsUrl,
    NEXT_PUBLIC_GA_MEASUREMENT_ID: optionalNonEmpty.refine(
      (v) => v === undefined || /^G-[A-Z0-9]{4,16}$/.test(v),
      { message: 'NEXT_PUBLIC_GA_MEASUREMENT_ID must look like G-XXXXXXXXXX.' },
    ),
    NEXT_PUBLIC_PLAUSIBLE_DOMAIN: optionalNonEmpty,
    NEXT_PUBLIC_PLAUSIBLE_HOST: optionalHttpsUrl,
    NEXT_PUBLIC_VERCEL_ENV: optionalNonEmpty,
    NEXT_PUBLIC_SPLASH: optionalNonEmpty.refine(
      (v) => v === undefined || v === 'on' || v === 'off',
      { message: 'NEXT_PUBLIC_SPLASH must be either "on" or "off".' },
    ),
  })
  .superRefine((data, ctx) => {
    if (!data.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY && !data.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'],
        message:
          'Either NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY is required.',
      });
    }
  });

export const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string({ error: 'SUPABASE_SERVICE_ROLE_KEY is required.' })
    .trim()
    .min(1, 'SUPABASE_SERVICE_ROLE_KEY is required.'),
  RESEND_API_KEY: optionalNonEmpty,
  RESEND_FROM_EMAIL: optionalNonEmpty,
  TURNSTILE_SECRET_KEY: optionalNonEmpty,
  SAFEPAY_API_KEY: optionalNonEmpty,
  SAFEPAY_WEBHOOK_SECRET: optionalNonEmpty,
  SAFEPAY_ENV: optionalNonEmpty.refine(
    (v) => v === undefined || v === 'sandbox' || v === 'production',
    { message: 'SAFEPAY_ENV must be either "sandbox" or "production".' },
  ),
  CRON_SECRET: optionalNonEmpty,
  SENTRY_DSN: optionalHttpsUrl,
  SENTRY_ORG: optionalNonEmpty,
  SENTRY_PROJECT: optionalNonEmpty,
  SENTRY_AUTH_TOKEN: optionalNonEmpty,
  CSP_MODE: optionalNonEmpty.refine(
    (v) => v === undefined || v === 'report-only' || v === 'enforce',
    { message: 'CSP_MODE must be either "report-only" or "enforce".' },
  ),
  VERCEL: optionalNonEmpty,
  VERCEL_ENV: optionalNonEmpty,
});

function formatZodIssues(issues) {
  return issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
}

/**
 * @param {Record<string, string | undefined>} [rawEnv]
 * @param {{ includeServer?: boolean }} [options]
 */
export function validateEnv(rawEnv = process.env, options = {}) {
  const { includeServer = true } = options;

  if (rawEnv.SKIP_ENV_VALIDATION === '1' || rawEnv.SKIP_ENV_VALIDATION === 'true') {
    return {
      publicEnv: rawEnv,
      serverEnv: includeServer ? rawEnv : undefined,
    };
  }

  const publicResult = publicEnvSchema.safeParse(rawEnv);
  const serverResult = includeServer ? serverEnvSchema.safeParse(rawEnv) : null;

  const issues = [
    ...(publicResult.success ? [] : publicResult.error.issues),
    ...(serverResult && !serverResult.success ? serverResult.error.issues : []),
  ];

  if (issues.length > 0) {
    throw new Error(
      `Invalid or missing environment variables for MIVESSORA build/startup:\n${formatZodIssues(issues)}`,
    );
  }

  return {
    publicEnv: publicResult.data,
    serverEnv: serverResult ? serverResult.data : undefined,
  };
}
