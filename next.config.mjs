import { createRequire } from 'node:module';
import path from 'node:path';
import bundleAnalyzer from '@next/bundle-analyzer';
import { validateEnv } from './lib/env-schema.mjs';

validateEnv(process.env, { includeServer: true });

const require = createRequire(import.meta.url);
const { withSentryConfig } = require('@sentry/nextjs/config');

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseHostname = supabaseUrl ? new URL(supabaseUrl).hostname : null;
const siteUrlValue = process.env.NEXT_PUBLIC_SITE_URL;
const parsedSiteUrl = siteUrlValue ? new URL(siteUrlValue) : null;
const canonicalHost = parsedSiteUrl?.hostname ?? null;
const alternateHost = canonicalHost
  ? canonicalHost.startsWith('www.')
    ? canonicalHost.slice(4)
    : `www.${canonicalHost}`
  : null;
const canonicalOrigin = parsedSiteUrl?.origin ?? null;

const nextConfig = {
  trailingSlash: false,
  htmlLimitedBots: /.*/,
  async headers() {
    const hstsValue =
      process.env.HSTS_PRELOAD === 'true'
        ? 'max-age=63072000; includeSubDomains; preload'
        : 'max-age=63072000; includeSubDomains';

    const baseSecurityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
      { key: 'Strict-Transport-Security', value: hstsValue },
      { key: 'Reporting-Endpoints', value: 'csp-endpoint="/api/csp-report"' },
      ...(process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production'
        ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }]
        : []),
    ];

    return [
      {
        source: '/:path*',
        headers: baseSecurityHeaders,
      },
    ];
  },
  async redirects() {
    if (!canonicalOrigin || !alternateHost) {
      return [];
    }

    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: alternateHost }],
        destination: `${canonicalOrigin}/:path*`,
        permanent: true,
      },
    ];
  },
  images: {
    remotePatterns: supabaseHostname
      ? [{
          protocol: 'https',
          hostname: supabaseHostname,
          pathname: '/storage/v1/object/public/product-images/**',
        }]
      : [],
    formats: ['image/avif', 'image/webp'],
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'framer-motion'],
  },
  compiler: {
    removeConsole:
      process.env.NODE_ENV === 'production' ? { exclude: ['error', 'warn'] } : false,
  },
  poweredByHeader: false,
  turbopack: {
    root: path.resolve(process.cwd()),
  },
};

export default withSentryConfig(withBundleAnalyzer(nextConfig), {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  sourcemaps: {
    delete: true,
  },
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
  },
});