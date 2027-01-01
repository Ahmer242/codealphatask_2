import type { MetadataRoute } from 'next';
import { absoluteSiteUrl } from '@/lib/site-url';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  if (process.env.VERCEL_ENV !== 'production') {
    return {
      rules: {
        userAgent: '*',
        disallow: '/',
      },
    };
  }

  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/cart',
        '/checkout',
        '/account',
        '/profile',
        '/login',
        '/register',
        '/forgot-password',
        '/reset-password',
        '/admin',
        '/wishlist',
        '/order-confirmation',
        '/search',
        '/*?*',
      ],
    },
    sitemap: absoluteSiteUrl('/sitemap.xml'),
  };
}
