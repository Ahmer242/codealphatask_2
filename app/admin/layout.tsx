import type { Metadata } from 'next';
import { NOINDEX_ROBOTS } from '@/lib/seo';

export const metadata: Metadata = {
  title: {
    default: 'Admin Portal',
    template: '%s | MIVESSORA Admin',
  },
  description:
    'Restricted MIVESSORA administration portal for managing store products, inventory variants, customer orders, and dashboard statistics.',
  robots: NOINDEX_ROBOTS,
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
