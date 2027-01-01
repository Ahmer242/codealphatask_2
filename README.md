# MIVESSORA

MIVESSORA is a cosmetics e-commerce application built with the Next.js App Router, TypeScript, React, Tailwind CSS, and Supabase. It includes a customer storefront, account features, checkout, and an admin workspace.

## Technology

- Next.js 16 and React 19
- TypeScript and Tailwind CSS
- Supabase Auth, Postgres, Row Level Security (RLS), and Storage
- Zustand for client-side cart state
- Safepay integration and Cash on Delivery (COD)
- Resend for transactional email
- Sentry and optional, consent-gated analytics
- Vercel deployment and analytics integrations

## Architecture

```text
Browser
  -> Next.js App Router pages and React components
  -> Route Handlers and Server Actions
  -> Domain logic in lib/
  -> Supabase (Auth, Postgres/RLS, Storage) and external providers
```

- `app/` contains storefront and account pages, layouts, metadata, and API Route Handlers.
- `components/` contains reusable UI organized by feature.
- `lib/` contains server and domain logic, including checkout, payments, email, auth, security, and Supabase clients.
- `proxy.ts` applies request-level security headers and API origin checks, refreshes Supabase sessions, and redirects unauthenticated users from protected routes. Route Handlers and Server Actions must still enforce authorization for their operations.
- Supabase access uses a browser publishable client, a cookie-aware server client for RLS-governed user operations, and a server-only service-role client for trusted elevated operations. Never expose the service-role key to the browser.
- `store/` and `hooks/` contain client state and reusable React hooks.

## Project structure

```text
app/
  account/              Customer account pages
  admin/                Admin pages and actions
  api/                  Route Handlers (account, auth, cart, checkout, orders, etc.)
  auth/                 Authentication callback and password flows
  cart/                 Shopping cart
  checkout/             Checkout flow
  order/                Order confirmation and guest order views
  products/             Product listing and product details
  search/               Search page
components/             Feature and shared UI components
docs/                   Setup, performance, audit, and catalog documentation
hooks/                  React hooks
lib/                    Domain logic and integrations
public/                 Static assets
scripts/                Maintenance and verification scripts
store/                  Client-side state
supabase/migrations/    SQL migration files in this checkout
tests/                  Unit and Playwright tests
types/                  Shared and Supabase TypeScript types
proxy.ts                Request proxy for security and route gating
instrumentation*.ts     Next.js server/client instrumentation
```

## Main features

- Product catalog, product details, search, reviews, and wishlist
- Guest and signed-in customer carts
- Server-calculated checkout quotes, coupons, shipping, and COD fees
- COD and Safepay payment methods
- Customer accounts, addresses, order history, and order tracking
- Admin product, order, review, and audit-log features
- Contact and newsletter forms, transactional email, and scheduled cart cleanup
- SEO metadata, sitemap, robots rules, security headers, and observability

Admin access is based on a verified Supabase user with the server-controlled `app_metadata` admin role. There are no default username/password credentials; do not add production credentials to this README.

## Local development

Prerequisites: Node.js and npm. The audit environment currently uses Node
24.18.0, but this repository does not pin a Node version; Node 22 has not been
benchmarked here.

1. Install dependencies:

   ```sh
   npm install
   ```

2. Copy `.env.example` to `.env` and set the required values for your local Supabase project. In PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   At minimum, configure the site URL, Supabase URL, Supabase publishable key, and server-only Supabase service-role key. The service-role key must remain private. Optional integrations and their variable names are listed in `.env.example`; environment values are validated by the application.

3. Start the development server:

   ```sh
   npm run dev
   ```

The local site is available at `http://localhost:3000`.

`npm run dev` uses Next.js 16's default Turbopack bundler. Use
`npm run dev:webpack` only when you need the Webpack fallback. In this audit,
three cold runs with `.next` cleared measured a 21.36-second median first
response for `/` (range 17.48-33.48 seconds). Warm-cache restarts reported a
1.52-second median `Ready` time and a 4.33-second median first `/` response.
These are local measurements, not a guarantee for every machine. Earlier
owner-supplied measurements reported 28.1 seconds for Turbopack versus
61.8 seconds for Webpack; they were not a controlled comparison with the
current run. HMR after a source edit was not re-measured in this audit.

Next.js 16.5 enables the persistent Turbopack development cache by default at
`.next/dev/cache/turbopack`. To clear only that cache, stop the dev server and
run `npm run clean:dev-cache`. The command retries locked-file errors and
reports when the server must be stopped before cleanup can complete. See
[Performance notes](docs/PERFORMANCE.md) for machine-specific benchmark
conditions and remaining measurements.

### Environment and integrations

- Public variables use the `NEXT_PUBLIC_` prefix and may be included in browser bundles. Never put secrets in these variables.
- `SUPABASE_SERVICE_ROLE_KEY`, provider secrets, email keys, and cron secrets are server-only.
- Safepay support is present, but its runtime and example/validation variable names currently differ. Check [the audit](docs/audit/AUDIT.md) and verify the provider configuration before enabling live payments.
- Analytics are optional and consent-gated. Configure only the provider you intend to use.

## Database and migrations

Supabase migrations are stored in `supabase/migrations/`. This checkout currently contains incremental policy-guard and product-deletion migrations; it does not contain a complete initial schema migration. Do not assume these files alone can initialize an empty project. Confirm the authoritative schema and migration workflow for your Supabase project, and apply database changes to staging before production.

The project also provides SQL templates and database verification scripts. Some scripts create or modify test records and require Supabase credentials; read each script before running it and use a dedicated non-production project.

## Useful commands

```sh
npm run dev          # Start the development server
npm run dev:webpack  # Start the development server with Webpack
npm run clean:dev-cache # Remove only the Turbopack development cache
npm run build        # Create a production build
npm run start        # Start the production build
npm run lint         # Run ESLint
npm run typecheck    # Run TypeScript checks
npm run test:unit    # Run unit tests
```

Additional Playwright, Supabase/RLS, checkout, accessibility, and performance checks are defined in `package.json`. Review each test's setup requirements before running it; database-backed checks should target non-production data.

## Deployment

The project is configured for Next.js deployment on Vercel. Set and verify environment variables separately for Production, Preview, and Development. Keep secrets server-side, ensure the production Supabase project and payment-provider environment are selected intentionally, and verify database migrations on staging before deployment.

## Further documentation

- [Supabase Auth setup](docs/SUPABASE_AUTH_SETUP.md)
- [Performance notes](docs/PERFORMANCE.md)
- [Security audit and remaining verification gates](docs/audit/AUDIT.md)
- [Catalog SQL template](docs/CATALOG_SQL_TEMPLATE.sql)
