import { Suspense } from 'react';
import type { Metadata } from 'next';
import NewsletterClient from '@/components/newsletter/NewsletterClient';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Subscribe to Skincare Updates & Newsletter',
  description:
    'Subscribe to the MIVESSORA newsletter for skincare launch updates, restock alerts, seasonal guides, and store news sent straight to your inbox.',
  path: '/newsletter',
});

export default function NewsletterPage() {
  return (
    <Suspense fallback={null}>
      <NewsletterClient />
    </Suspense>
  );
}
