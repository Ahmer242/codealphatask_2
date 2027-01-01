'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BarChart3,
  ClipboardList,
  Eye,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  ShoppingBag,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';

export type AdminSection = 'dashboard' | 'products' | 'orders' | 'reviews' | 'audit-log';

interface AdminShellProps {
  activeSection: AdminSection;
  badgeLabel: string;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  id: AdminSection;
  href: string;
  label: string;
  icon: typeof BarChart3;
}> = [
  { id: 'dashboard', href: '/admin/dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'products', href: '/admin/products', label: 'Products & Inventory', icon: Package },
  { id: 'orders', href: '/admin/orders', label: 'Orders', icon: ShoppingBag },
  { id: 'reviews', href: '/admin/reviews', label: 'Review Moderation', icon: MessageSquare },
  { id: 'audit-log', href: '/admin/audit-log', label: 'Audit Log', icon: ClipboardList },
];

export default function AdminShell({ activeSection, badgeLabel, children }: AdminShellProps) {
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/admin/logout', { method: 'POST' });
      if (!response.ok) {
        toast.error('Unable to log out. Please try again.');
        return;
      }
      toast.success('Logged out successfully');
      router.push('/admin/login');
      router.refresh();
    } catch {
      toast.error('Unable to log out. Please try again.');
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col">
      <header className="bg-ivory border-b border-neutral-200 sticky top-0 z-40">
        <div className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((prev) => !prev)}
              className="md:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-neutral-700 hover:bg-neutral-100"
              aria-label={sidebarOpen ? 'Close admin navigation' : 'Open admin navigation'}
              aria-expanded={sidebarOpen}
            >
              {sidebarOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
            </button>
            <Link href="/admin/dashboard" className="text-lg sm:text-xl font-bold text-neutral-900">
              MIVESSORA Admin
            </Link>
            <div className="hidden sm:block">
              <Badge variant="info">{badgeLabel}</Badge>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/" target="_blank" rel="noopener noreferrer">
              <Button variant="outline" size="sm" icon={<Eye size={16} aria-hidden="true" />}>
                <span className="hidden sm:inline">View Store</span>
              </Button>
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              icon={<LogOut size={16} aria-hidden="true" />}
            >
              <span className="hidden sm:inline">Logout</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex relative">
        {sidebarOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-30 md:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        <aside
          className={`fixed md:static inset-y-0 left-0 z-40 w-64 bg-white border-r border-neutral-200 p-4 flex flex-col justify-between transition-transform duration-200 md:translate-x-0 ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <nav aria-label="Admin navigation" className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={() => setSidebarOpen(false)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary-blue border border-deeper-blue text-deep-ocean'
                      : 'text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="pt-4 border-t border-neutral-200 text-xs text-neutral-500">
            <p>Gated by app_metadata</p>
            <p className="mt-0.5">MIVESSORA Operations</p>
          </div>
        </aside>

        <main className="flex-1 min-w-0 p-4 sm:p-6 md:p-8">{children}</main>
      </div>
    </div>
  );
}
