'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BarChart3, Package, Plus, ShoppingBag, Users } from 'lucide-react';
import AdminShell from '@/components/admin/AdminShell';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { formatDate, formatPrice } from '@/lib/utils';

interface DashboardOrderRow {
  id: string;
  order_number?: string;
  total: number | string;
  status: string;
  created_at: string;
  shipping_address?: {
    name?: string;
  } | null;
  items?: Array<{
    product_name?: string;
  }>;
}

interface DashboardStatsPayload {
  totalRevenue: number;
  totalOrders: number;
  totalProducts: number;
  totalCustomers: number;
  recentOrders: DashboardOrderRow[];
}

export default function AdminDashboardPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<DashboardStatsPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadStats() {
      try {
        const res = await fetch('/api/admin/stats');
        const json = (await res.json()) as {
          success?: boolean;
          data?: DashboardStatsPayload;
          error?: string;
        };
        if (cancelled) return;
        if (res.ok && json.success && json.data) {
          setDashboardData(json.data);
        } else {
          setLoadError(json.error || 'Unable to load store statistics.');
        }
      } catch {
        if (!cancelled) setLoadError('Network error loading dashboard stats.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void loadStats();
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = [
    {
      title: 'Confirmed Revenue',
      value: formatPrice(dashboardData?.totalRevenue ?? 0),
      icon: <BarChart3 size={22} aria-hidden="true" />,
    },
    {
      title: 'Orders',
      value: String(dashboardData?.totalOrders ?? 0),
      icon: <ShoppingBag size={22} aria-hidden="true" />,
    },
    {
      title: 'Active Products',
      value: String(dashboardData?.totalProducts ?? 0),
      icon: <Package size={22} aria-hidden="true" />,
    },
    {
      title: 'Customers',
      value: String(dashboardData?.totalCustomers ?? 0),
      icon: <Users size={22} aria-hidden="true" />,
    },
  ];

  const recentOrders = (dashboardData?.recentOrders ?? []).map((o) => ({
    id: o.order_number || o.id,
    customer: o.shipping_address?.name || 'Guest Customer',
    product: o.items?.[0]?.product_name || 'Order Item',
    total: Number(o.total || 0),
    status: o.status,
    date: o.created_at,
  }));

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'delivered':
      case 'completed':
        return 'success';
      case 'processing':
      case 'pending':
        return 'warning';
      case 'shipped':
      case 'confirmed':
        return 'info';
      default:
        return 'default';
    }
  };

  return (
    <AdminShell activeSection="dashboard" badgeLabel="Dashboard">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 md:mb-8">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900 mb-1">Dashboard</h1>
            <p className="text-xs sm:text-sm md:text-base text-neutral-600">
              Live MIVESSORA catalog, customer, and order summary.
            </p>
          </div>
          <Link href="/admin/products/add" className="w-full sm:w-auto">
            <Button icon={<Plus size={18} aria-hidden="true" />} className="w-full sm:w-auto text-sm md:text-base">
              Add Product
            </Button>
          </Link>
        </div>

        {loadError && (
          <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {loadError}
          </div>
        )}

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 md:mb-8 animate-pulse">
            {Array.from({ length: 4 }).map((_, index) => (
              <Card key={index}>
                <CardContent className="p-4 sm:p-6 space-y-4">
                  <div className="h-9 w-9 rounded-lg bg-neutral-200" />
                  <div className="h-7 w-28 rounded bg-neutral-200" />
                  <div className="h-4 w-20 rounded bg-neutral-200" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 md:mb-8">
            {stats.map((stat) => (
              <Card key={stat.title} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4 sm:p-6">
                  <div className="mb-3 inline-flex p-2 bg-neutral-100 rounded-lg text-neutral-900">
                    {stat.icon}
                  </div>
                  <p className="text-xl sm:text-2xl font-bold text-neutral-900 mb-1">{stat.value}</p>
                  <p className="text-xs sm:text-sm text-neutral-600">{stat.title}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Card>
          <CardHeader>
            <div className="flex flex-col xs:flex-row items-start xs:items-center justify-between gap-3">
              <CardTitle className="text-lg sm:text-xl">Recent Orders</CardTitle>
              <Link href="/admin/orders" className="w-full xs:w-auto">
                <Button size="sm" variant="outline" className="w-full xs:w-auto text-xs sm:text-sm">
                  View All Orders
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <p className="text-sm text-neutral-600">Loading recent orders...</p>
            ) : recentOrders.length === 0 ? (
              <p className="text-sm text-neutral-600 py-4">No orders have been placed yet.</p>
            ) : (
              <div className="space-y-3 sm:space-y-4">
                {recentOrders.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-col xs:flex-row xs:items-center xs:justify-between gap-3 p-3 sm:p-4 bg-neutral-50 rounded-lg"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <p className="font-semibold text-xs sm:text-sm text-neutral-900">{order.id}</p>
                        <Badge variant={getStatusColor(order.status)} size="sm">
                          {order.status}
                        </Badge>
                      </div>
                      <p className="text-xs sm:text-sm text-neutral-600 truncate">{order.customer}</p>
                      <p className="text-xs sm:text-sm text-neutral-600 truncate">{order.product}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="font-bold text-sm sm:text-base text-neutral-900 mb-1">
                        {formatPrice(order.total)}
                      </p>
                      <p className="text-xs text-neutral-600">{formatDate(order.date)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
