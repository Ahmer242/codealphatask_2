import 'server-only';

import { createClient as createSupabaseJsClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

type ServiceSupabaseClient = SupabaseClient;

declare global {
  // Preserve the instance across Next.js development reloads in the same runtime.
  var MIVESSORAServiceSupabase: ServiceSupabaseClient | undefined;
  var MIVESSORAAnonSupabase: ServiceSupabaseClient | undefined;
}

/**
 * Stateless anon/publishable Supabase client governed by Postgres RLS.
 * Safe for public cached server reads (e.g. sitemap) without reading cookies.
 */
export const getAnonSupabase = (): ServiceSupabaseClient => {
  if (globalThis.MIVESSORAAnonSupabase) {
    return globalThis.MIVESSORAAnonSupabase;
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are required');
  }

  globalThis.MIVESSORAAnonSupabase = createSupabaseJsClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return globalThis.MIVESSORAAnonSupabase;
};

/**
 * Server-side Supabase client using the SERVICE ROLE key (Singleton).
 * Bypasses RLS — use ONLY in API routes and server actions, never in the browser.
 */
export const getServiceSupabase = (): ServiceSupabaseClient => {
  if (globalThis.MIVESSORAServiceSupabase) {
    return globalThis.MIVESSORAServiceSupabase;
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL is not set in environment variables');
  }

  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for server-side database operations');
  }

  globalThis.MIVESSORAServiceSupabase = createSupabaseJsClient(supabaseUrl, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  console.info('[supabase] initialized reusable service client');
  return globalThis.MIVESSORAServiceSupabase;
};

/**
 * Cookie-aware Supabase client for regular (RLS-governed) server-side reads/writes —
 * e.g. the customer-facing checkout POST. Does NOT bypass RLS.
 */
export async function createClient() {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Supabase URL and anon key are required for server-side auth operations');
  }

  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabaseAnonKey!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, {
              ...options,
              path: options?.path ?? '/',
              sameSite: options?.sameSite ?? 'lax',
              secure: process.env.NODE_ENV === 'production' ? true : options?.secure,
            })
          );
        } catch {
          // Called from a Server Component - safe to ignore if middleware refreshes sessions
        }
      },
    },
  });
}