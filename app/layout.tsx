import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Manrope } from 'next/font/google';
import ClientLayoutWrapper from '@/components/layout/ClientLayoutWrapper';
import SplashRoot from '@/components/splash/SplashRoot';
import { SPLASH_INIT_SCRIPT } from '@/components/splash/splash-script';
import {
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_TITLE,
  SITE_LOCALE,
  SITE_NAME,
} from '@/lib/seo';
import { getSiteUrl } from '@/lib/site-url';
import './globals.css';

const manrope = Manrope({ subsets: ['latin'], display: 'swap', variable: '--font-manrope' });
const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
  : undefined;

export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  themeColor: '#C6D8E6',
};

const isNonProdDeploy =
  Boolean(process.env.VERCEL_ENV) && process.env.VERCEL_ENV !== 'production';

export const metadata: Metadata = {
  metadataBase: getSiteUrl(),
  ...(isNonProdDeploy ? { robots: { index: false, follow: false } } : {}),
  title: {
    default: DEFAULT_SITE_TITLE,
    template: '%s | MIVESSORA',
  },
  description: DEFAULT_SITE_DESCRIPTION,
  openGraph: {
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
    url: '/',
    siteName: SITE_NAME,
    locale: SITE_LOCALE,
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: DEFAULT_SITE_TITLE,
    description: DEFAULT_SITE_DESCRIPTION,
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const requestHeaders = await headers();
  const nonce = requestHeaders.get('x-nonce') ?? undefined;

  return (
    <html lang="en" className={manrope.variable} suppressHydrationWarning>
      <head>
        {process.env.NEXT_PUBLIC_SPLASH === 'on' ? (
          <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SPLASH_INIT_SCRIPT }} />
        ) : null}
        {supabaseOrigin ? <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" /> : null}
      </head>
      <body className={`${manrope.className} bg-ivory text-neutral-900 antialiased`}>
        {process.env.NEXT_PUBLIC_SPLASH === 'on' ? <SplashRoot /> : null}
        <ClientLayoutWrapper
          nonce={nonce}
          enableVercelTelemetry={Boolean(process.env.VERCEL)}
        >
          {children}
        </ClientLayoutWrapper>
      </body>
    </html>
  );
}
