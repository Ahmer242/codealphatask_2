import type { Metadata } from 'next';
import ContactClient from '@/components/contact/ContactClient';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Contact Customer Support — Questions & Orders',
  description:
    'Contact the MIVESSORA customer support team in Pakistan for product questions, order updates, shipping inquiries, and assistance before ordering.',
  path: '/contact',
});

export default function ContactPage() {
  return <ContactClient />;
}
