'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { Search, Eye, Trash2, LogOut, BarChart3, ShoppingBag, Package, Menu, X, MessageSquare, ClipboardList } from 'lucide-react';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import { formatPrice, formatDate } from '@/lib/utils';
import toast from 'react-hot-toast';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

// Must mirror the CHECK constraints in the orders table exactly
const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'refunded',
] as const;
type OrderStatus = (typeof ORDER_STATUSES)[number];

type PaymentStatus = 'pending' | 'completed' | 'failed' | 'refunded';

interface OrderItem {
  id: string;
  product_id: string | null;
  variant_id: string | null;
  product_name: string;
  product_image: string | null;
  sku: string | null;
  size: string | null;
  color: string | null;
  price: number;
  quantity: number;
  subtotal: number;
}

interface ShippingAddress {
  name?: string;
  email?: string;
  phone?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
}

interface Order {
  id: string;
  order_number: string;
  user_id: string | null;
  status: OrderStatus;
  payment_status: PaymentStatus;
  subtotal: number;
  shipping: number;
  tax: number;
  discount: number;
  total: number;
  currency: string;
  shipping_address: ShippingAddress;
  coupon_code: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  order_items: OrderItem[];
}

export default function AdminOrdersPage() {
  const router = useRouter();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | OrderStatus>('all');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Initial load
  useEffect(() => {
    let cancelled = false;
    async function fetchOrders() {
      try {
        const res = await fetch('/api/orders');
        const json = await res.json();
        if (cancelled) return;
        if (json.success) {
          setOrders(json.data || []);
        } else {
          toast.error(json.error || 'Failed to load orders');
        }
      } catch (err) {
        console.error('Failed to load orders', err);
        if (!cancelled) toast.error('Failed to load orders');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void fetchOrders();
    return () => {
      cancelled = true;
    };
  }, []);

  // Real-time subscription — keeps the table in sync with public.orders
  // (new orders from checkout, status changes from other admin sessions, etc.)
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel('admin-orders-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders' },
        async (payload) => {
          const res = await fetch(`/api/orders/${payload.new.id}`);
          const json = await res.json();
          if (json.success) {
            setOrders((prev) => [json.data as Order, ...prev]);
            toast.success(`New order ${json.data.order_number}`);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'orders' },
        (payload) => {
          const updated = payload.new as Order;
          setOrders((prev) =>
            prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o))
          );
          setSelectedOrder((prev) =>
            prev && prev.id === updated.id ? { ...prev, ...updated } : prev
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'orders' },
        (payload) => {
          setOrders((prev) => prev.filter((o) => o.id !== payload.old.id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 768);
      if (window.innerWidth >= 768) {
        setSidebarOpen(false);
      }
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/admin/logout', { method: 'POST' });
      if (!response.ok) {
        toast.error('Unable to log out. Please try again.');
        return;
      }
      toast.success('Logged out successfully');
      router.push('/admin/login');
    } catch (error) {
      console.error('Admin logout failed:', error);
      toast.error('Unable to log out. Please try again.');
    }
  };

  const handleStatusChange = async (orderId: string, newStatus: OrderStatus) => {
    const previous = orders;
    setUpdatingId(orderId);

    // Optimistic update
    setOrders((prev) =>
      prev.map((order) => (order.id === orderId ? { ...order, status: newStatus } : order))
    );

    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();

      if (!json.success) {
        throw new Error(json.error || 'Update failed');
      }

      toast.success('Order status updated');
    } catch (err) {
      console.error('Status update failed', err);
      setOrders(previous); // roll back
      toast.error('Failed to update order status');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteOrder = async (order: Order) => {
    if (!window.confirm(`Delete order ${order.order_number}? This action cannot be undone.`)) {
      return;
    }

    setDeletingId(order.id);
    try {
      const res = await fetch(`/api/orders/${order.id}`, { method: 'DELETE' });
      const json = await res.json();

      if (!json.success) {
        throw new Error(json.error || 'Delete failed');
      }

      setOrders((prev) => prev.filter((item) => item.id !== order.id));
      setSelectedOrder((prev) => (prev?.id === order.id ? null : prev));
      toast.success('Order deleted');
    } catch (err) {
      console.error('Order deletion failed', err);
      toast.error('Failed to delete order');
    } finally {
      setDeletingId(null);
    }
  };

  const getStatusVariant = (status: OrderStatus) => {
    switch (status) {
      case 'delivered':
        return 'success';
      case 'shipped':
      case 'confirmed':
        return 'info';
      case 'processing':
        return 'warning';
      case 'cancelled':
      case 'refunded':
        return 'danger';
      default:
        return 'default';
    }
  };

  const getPaymentVariant = (status: PaymentStatus) => {
    switch (status) {
      case 'completed':
        return 'success';
      case 'pending':
        return 'warning';
      case 'failed':
        return 'danger';
      default:
        return 'default';
    }
  };

  const filteredOrders = orders.filter((order) => {
    const customer = order.shipping_address?.name || '';
    const email = order.shipping_address?.email || '';
    const firstProduct = order.order_items?.[0]?.product_name || '';

    const matchesSearch =
      order.order_number.toLowerCase().includes(searchQuery.toLowerCase()) ||
      customer.toLowerCase().includes(searchQuery.toLowerCase()) ||
      email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      firstProduct.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesFilter = filterStatus === 'all' || order.status === filterStatus;

    return matchesSearch && matchesFilter;
  });

  const closeSidebar = () => setSidebarOpen(false);

  const handleDownloadPdf = (order: Order) => {
    const printWindow = window.open('', '_blank', 'width=900,height=700');

    if (!printWindow) {
      toast.error('Your browser blocked the PDF window. Please allow popups and try again.');
      return;
    }

    const address = order.shipping_address || {};
    const itemsHtml = (order.order_items || [])
      .map(
        (item) => `
          <tr>
            <td>${item.product_name}</td>
            <td>${item.sku || '—'}</td>
            <td>${item.size || '—'}</td>
            <td>${item.color || '—'}</td>
            <td>${item.quantity}</td>
            <td>${formatPrice(item.price)}</td>
            <td>${formatPrice(item.subtotal)}</td>
          </tr>
        `
      )
      .join('');

    const html = `
      <!doctype html>
      <html>
        <head>
          <title>${order.order_number} Invoice</title>
          <style>
            body { font-family: Arial, sans-serif; color: #111827; margin: 24px; }
            html { background: #ffffff; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; }
            h1 { margin: 0; font-size: 28px; }
            .meta { font-size: 13px; color: #4b5563; }
            .section { margin-top: 24px; }
            .section-title { font-size: 16px; font-weight: 700; margin-bottom: 8px; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { border: 1px solid #e5e7eb; padding: 8px 10px; text-align: left; font-size: 12px; }
            th { background: #f3f4f6; }
            .totals { width: 280px; margin-left: auto; margin-top: 16px; }
            .totals-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px; }
            .totals-row.total { font-weight: 700; border-top: 1px solid #e5e7eb; margin-top: 6px; padding-top: 10px; }
            .badge { display: inline-block; padding: 4px 8px; border-radius: 9999px; background: #f3f4f6; font-size: 12px; }
            @media print {
              html, body { margin: 0; }
              body { padding: 0.75in; box-sizing: border-box; }
              .no-print { display: none !important; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1>${order.order_number}</h1>
              <div class="meta">Issued: ${formatDate(order.created_at)}</div>
            </div>
            <div>
              <div class="badge">Status: ${order.status}</div>
              <div class="badge" style="margin-top: 8px;">Payment: ${order.payment_status}</div>
            </div>
          </div>

          <div class="grid section">
            <div>
              <div class="section-title">Shipping Address</div>
              <div class="meta">
                <div>${address.name || 'N/A'}</div>
                <div>${address.email || ''}</div>
                <div>${address.phone || ''}</div>
                <div>${address.address_line1 || ''}${address.address_line2 ? ', ' + address.address_line2 : ''}</div>
                <div>${[address.city, address.state, address.postal_code].filter(Boolean).join(', ')}</div>
                <div>${address.country || ''}</div>
              </div>
            </div>
            <div>
              <div class="section-title">Order Summary</div>
              <div class="meta">
                <div>Coupon: ${order.coupon_code || '—'}</div>
                <div>Currency: ${order.currency || 'PKR'}</div>
                <div>Notes: ${order.notes || '—'}</div>
              </div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">Items</div>
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>SKU</th>
                  <th>Size</th>
                  <th>Color</th>
                  <th>Qty</th>
                  <th>Unit Price</th>
                  <th>Subtotal</th>
                </tr>
              </thead>
              <tbody>
                ${itemsHtml || '<tr><td colspan="7">No items</td></tr>'}
              </tbody>
            </table>
          </div>

          <div class="totals">
            <div class="totals-row"><span>Subtotal</span><span>${formatPrice(order.subtotal)}</span></div>
            <div class="totals-row"><span>Shipping</span><span>${formatPrice(order.shipping)}</span></div>

            ${order.discount > 0 ? `<div class="totals-row"><span>Discount</span><span>-${formatPrice(order.discount)}</span></div>` : ''}
            <div class="totals-row total"><span>Total</span><span>${formatPrice(order.total)}</span></div>
          </div>
        </body>
      </html>
    `;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();

    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
      printWindow.close();
    }, 250);
  };

  const renderStatusSelect = (order: Order) => (
    <select
      aria-label={`Order status for ${order.order_number}`}
      value={order.status}
      disabled={updatingId === order.id}
      onChange={(e) => handleStatusChange(order.id, e.target.value as OrderStatus)}
      className="px-2 md:px-3 py-1.5 text-xs md:text-sm font-medium rounded-lg border-2 border-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-900 disabled:opacity-50"
    >
      {ORDER_STATUSES.map((s) => (
        <option key={s} value={s}>
          {s.charAt(0).toUpperCase() + s.slice(1)}
        </option>
      ))}
    </select>
  );

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Header */}
      <header className="bg-ivory border-b border-neutral-200 sticky top-0 z-50">
        <div className="px-3 sm:px-4 md:px-6 py-3 md:py-4">
          <div className="flex items-center justify-between gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="md:hidden p-2 hover:bg-neutral-100/60 rounded-lg transition-colors"
              aria-label="Toggle menu"
            >
              {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
            </button>

            <Link href="/admin/dashboard" className="flex items-center gap-2.5 group">
              <img
                src="/images/logo.png"
                alt="MIVESSORA Logo"
                className="h-7 sm:h-8 w-auto object-contain"
              />
              <span className="text-lg sm:text-xl font-bold text-neutral-900">Admin</span>
            </Link>

            <div className="hidden xs:block">
              <Badge variant="info">Orders</Badge>
            </div>

            <Button
              variant="ghost"
              onClick={handleLogout}
              icon={<LogOut size={16} />}
              className="text-xs sm:text-sm"
            >
              <span className="hidden xs:inline">Logout</span>
            </Button>
          </div>

          <div className="sm:hidden mt-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={16} />
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-900"
              />
            </div>
          </div>
        </div>
      </header>

      <div className="flex relative min-h-[calc(100vh-60px)]">
        {/* Sidebar */}
        <aside
          className={`fixed md:static left-0 md:h-auto w-64 bg-ivory border-r border-neutral-200 transform transition-transform duration-200 z-40 md:z-0 md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'
            } md:w-64 md:min-h-[calc(100vh-73px)] md:sticky md:top-[60px] md:pt-0`}
          style={{ top: 'var(--admin-header-height)', height: 'calc(100vh - var(--admin-header-height))' }}
        >
          <nav className="p-4 space-y-2 mt-0">
            <Link
              href="/admin/dashboard"
              onClick={closeSidebar}
              className="flex items-center gap-3 px-4 py-3 text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors"
            >
              <BarChart3 size={20} />
              <span className="font-medium text-sm md:text-base">Dashboard</span>
            </Link>
            <Link
              href="/admin/products"
              onClick={closeSidebar}
              className="flex items-center gap-3 px-4 py-3 text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors"
            >
              <Package size={20} />
              <span className="font-medium text-sm md:text-base">Products</span>
            </Link>
            <Link
              href="/admin/orders"
              onClick={closeSidebar}
              className="flex items-center gap-3 px-4 py-3 bg-primary-blue border border-deeper-blue text-deep-ocean rounded-lg"
            >
              <ShoppingBag size={20} />
              <span className="font-medium text-sm md:text-base">Orders</span>
            </Link>
            <Link
              href="/admin/reviews"
              onClick={closeSidebar}
              className="flex items-center gap-3 px-4 py-3 text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors"
            >
              <MessageSquare size={20} />
              <span className="font-medium text-sm md:text-base">Review Moderation</span>
            </Link>
            <Link
              href="/admin/audit-log"
              onClick={closeSidebar}
              className="flex items-center gap-3 px-4 py-3 text-neutral-700 hover:bg-neutral-100 rounded-lg transition-colors"
            >
              <ClipboardList size={20} />
              <span className="font-medium text-sm md:text-base">Audit Log</span>
            </Link>
          </nav>
        </aside>

        {sidebarOpen && (
          <button type="button" aria-label="Close sidebar" className="fixed left-0 right-0 bottom-0 bg-black/50 md:hidden z-30 border-0 p-0" style={{ top: 'var(--admin-header-height)' }} onClick={closeSidebar} />
        )}

        {/* Main Content */}
        <main className="flex-1 min-w-0 w-full px-3 sm:px-4 md:px-6 lg:px-8 py-6 md:py-8">
          <div className="max-w-7xl mx-auto">
            <div className="mb-6 md:mb-8">
              <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900 mb-1">Orders</h1>
              <p className="text-xs sm:text-sm md:text-base text-neutral-600">
                Manage customer orders ({filteredOrders.length} orders)
              </p>
            </div>

            {/* Filter Section */}
            <Card className="p-3 sm:p-4 mb-4 sm:mb-6">
              <div className="flex flex-col xs:flex-row items-start xs:items-center gap-3 xs:gap-4">
                <span className="text-xs sm:text-sm font-medium text-neutral-700 whitespace-nowrap">Filter:</span>
                <div className="flex flex-wrap gap-2 w-full xs:w-auto">
                  {(['all', ...ORDER_STATUSES] as const).map((status) => (
                    <button
                      key={status}
                      onClick={() => setFilterStatus(status)}
                      className={`px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium rounded-lg transition-all whitespace-nowrap ${filterStatus === status
                          ? 'bg-primary-blue border border-deeper-blue text-deep-ocean'
                          : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                        }`}
                    >
                      {status.charAt(0).toUpperCase() + status.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </Card>

            {loading ? (
              <div className="space-y-4 animate-pulse" aria-label="Loading orders">
                {Array.from({ length: 4 }).map((_, index) => (
                  <Card key={index} className="p-4 sm:p-6">
                    <div className="flex flex-col sm:flex-row gap-4 justify-between">
                      <div className="space-y-3 flex-1"><div className="h-5 w-32 rounded bg-neutral-200" /><div className="h-4 w-48 rounded bg-neutral-200" /><div className="h-4 w-64 rounded bg-neutral-200" /></div>
                      <div className="space-y-3 sm:w-32"><div className="h-5 w-24 rounded bg-neutral-200" /><div className="h-9 w-full rounded bg-neutral-200" /></div>
                    </div>
                  </Card>
                ))}
              </div>
            ) : filteredOrders.length === 0 ? (
              <Card className="p-8 text-center text-neutral-500 text-sm">No orders found</Card>
            ) : isMobile ? (
              <div className="grid grid-cols-1 gap-4">
                {filteredOrders.map((order) => {
                  const customer = order.shipping_address?.name || 'Guest';
                  const email = order.shipping_address?.email || 'N/A';
                  const firstItem = order.order_items?.[0];
                  const extraCount = (order.order_items?.length || 1) - 1;
                  const totalQty = order.order_items?.reduce((sum, i) => sum + i.quantity, 0) || 0;

                  return (
                    <Card key={order.id} className="hover:shadow-md transition-shadow">
                      <CardContent className="p-4">
                        <div className="space-y-3">
                          <div className="flex justify-between items-start gap-2">
                            <div>
                              <p className="font-bold text-sm text-neutral-900">{order.order_number}</p>
                              <p className="text-xs text-neutral-600 mt-0.5">{formatDate(order.created_at)}</p>
                            </div>
                            <div className="flex flex-col items-end gap-1">
                              <Badge variant={getStatusVariant(order.status)} size="sm">
                                {order.status.charAt(0).toUpperCase() + order.status.slice(1)}
                              </Badge>
                              <Badge variant={getPaymentVariant(order.payment_status)} size="sm">
                                {order.payment_status}
                              </Badge>
                            </div>
                          </div>

                          <div className="border-t border-neutral-200 pt-3">
                            <p className="text-sm font-medium text-neutral-900">{customer}</p>
                            <p className="text-xs text-neutral-600">{email}</p>
                          </div>

                          <div className="border-t border-neutral-200 pt-3">
                            <p className="text-sm text-neutral-700">
                              {firstItem?.product_name || 'No items'}
                              {extraCount > 0 ? ` +${extraCount} more` : ''}
                            </p>
                            <p className="text-xs text-neutral-600">Qty: {totalQty}</p>
                            <p className="text-sm font-bold text-neutral-900 mt-2">
                              {formatPrice(order.total)}
                            </p>
                          </div>

                          <div className="border-t border-neutral-200 pt-3 space-y-2">
                            {renderStatusSelect(order)}
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                icon={<Eye size={14} />}
                                onClick={() => setSelectedOrder(order)}
                                className="flex-1 text-xs"
                              >
                                View Details
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                icon={<Trash2 size={14} />}
                                onClick={() => handleDeleteOrder(order)}
                                disabled={deletingId === order.id}
                                aria-label={`Delete order ${order.order_number}`}
                                className="px-3"
                              />
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <CardContent className="p-0">
                  <div className="overflow-x-auto w-full">
                    <table className="w-full text-sm">
                      <thead className="bg-neutral-50 border-b border-neutral-200">
                        <tr>
                          <th className="text-left py-3.5 px-3 font-semibold text-neutral-900 text-xs sm:text-sm whitespace-nowrap">Order #</th>
                          <th className="text-left py-3.5 px-3 font-semibold text-neutral-900 text-xs sm:text-sm">Customer</th>
                          <th className="text-left py-3.5 px-3 font-semibold text-neutral-900 text-xs sm:text-sm hidden lg:table-cell">Product</th>
                          <th className="text-left py-3.5 px-3 font-semibold text-neutral-900 text-xs sm:text-sm hidden sm:table-cell whitespace-nowrap">Date</th>
                          <th className="text-left py-3.5 px-3 font-semibold text-neutral-900 text-xs sm:text-sm whitespace-nowrap">Total</th>
                          <th className="text-left py-3.5 px-3 font-semibold text-neutral-900 text-xs sm:text-sm whitespace-nowrap">Payment</th>
                          <th className="text-left py-3.5 px-3 font-semibold text-neutral-900 text-xs sm:text-sm whitespace-nowrap">Status</th>
                          <th className="text-right py-3.5 px-3 font-semibold text-neutral-900 text-xs sm:text-sm whitespace-nowrap">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {filteredOrders.map((order) => {
                          const customer = order.shipping_address?.name || 'Guest';
                          const email = order.shipping_address?.email || 'N/A';
                          const firstItem = order.order_items?.[0];
                          const extraCount = (order.order_items?.length || 1) - 1;
                          const totalQty = order.order_items?.reduce((sum, i) => sum + i.quantity, 0) || 0;

                          return (
                            <tr key={order.id} className="hover:bg-neutral-50 transition-colors">
                              <td className="py-3 px-3 font-medium text-neutral-900 text-xs sm:text-sm whitespace-nowrap">
                                {order.order_number}
                              </td>
                              <td className="py-3 px-3 text-xs sm:text-sm max-w-[160px] sm:max-w-[200px] truncate">
                                <div>
                                  <p className="font-medium text-neutral-900 truncate">{customer}</p>
                                  <p className="text-neutral-500 text-xs truncate hidden xs:block">{email}</p>
                                </div>
                              </td>
                              <td className="py-3 px-3 text-neutral-700 text-xs sm:text-sm hidden lg:table-cell max-w-[200px] truncate">
                                <p className="truncate font-medium text-neutral-800">
                                  {firstItem?.product_name || 'No items'}
                                  {extraCount > 0 ? ` +${extraCount} more` : ''}
                                </p>
                                <p className="text-neutral-500 text-xs">Qty: {totalQty}</p>
                              </td>
                              <td className="py-3 px-3 text-neutral-600 text-xs sm:text-sm hidden sm:table-cell whitespace-nowrap">
                                {formatDate(order.created_at)}
                              </td>
                              <td className="py-3 px-3 font-semibold text-neutral-900 text-xs sm:text-sm whitespace-nowrap">
                                {formatPrice(order.total)}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <Badge variant={getPaymentVariant(order.payment_status)} size="sm">
                                  {order.payment_status}
                                </Badge>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                {renderStatusSelect(order)}
                              </td>
                              <td className="py-3 px-3 text-right whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    icon={<Eye size={14} />}
                                    onClick={() => setSelectedOrder(order)}
                                    className="text-xs px-2.5 py-1"
                                  >
                                    <span>View</span>
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    icon={<Trash2 size={14} />}
                                    onClick={() => handleDeleteOrder(order)}
                                    disabled={deletingId === order.id}
                                    aria-label={`Delete order ${order.order_number}`}
                                    className="px-2.5 py-1"
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}


          </div>
        </main>
      </div>

      {/* Order Details Modal */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Order details for ${selectedOrder.order_number}`}
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
        >
          <div
            className="bg-white rounded-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto"
          >
            <div className="p-5 border-b border-neutral-200 flex items-center justify-between sticky top-0 bg-white">
              <div>
                <h2 className="text-lg font-bold text-neutral-900">{selectedOrder.order_number}</h2>
                <p className="text-xs text-neutral-500">{formatDate(selectedOrder.created_at)}</p>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="p-2 hover:bg-neutral-100 rounded-lg"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="flex flex-wrap gap-2">
                <Badge variant={getStatusVariant(selectedOrder.status)}>{selectedOrder.status}</Badge>
                <Badge variant={getPaymentVariant(selectedOrder.payment_status)}>
                  Payment: {selectedOrder.payment_status}
                </Badge>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-neutral-900 mb-2">Shipping Address</h3>
                <div className="text-sm text-neutral-700 space-y-0.5">
                  <p>{selectedOrder.shipping_address?.name || 'N/A'}</p>
                  <p>{selectedOrder.shipping_address?.email}</p>
                  <p>{selectedOrder.shipping_address?.phone}</p>
                  <p>
                    {selectedOrder.shipping_address?.address_line1}
                    {selectedOrder.shipping_address?.address_line2
                      ? `, ${selectedOrder.shipping_address.address_line2}`
                      : ''}
                  </p>
                  <p>
                    {[
                      selectedOrder.shipping_address?.city,
                      selectedOrder.shipping_address?.state,
                      selectedOrder.shipping_address?.postal_code,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  <p>{selectedOrder.shipping_address?.country}</p>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-neutral-900 mb-2">Items</h3>
                <div className="space-y-2">
                  {selectedOrder.order_items?.map((item) => (
                    <div
                      key={item.id}
                      className="flex justify-between items-center text-sm border-b border-neutral-100 pb-2"
                    >
                      <div>
                        <p className="font-medium text-neutral-900">{item.product_name}</p>
                        <p className="text-xs text-neutral-600">
                          {[item.sku, item.size, item.color].filter(Boolean).join(' · ')} · Qty {item.quantity}
                        </p>
                      </div>
                      <p className="font-medium text-neutral-900">{formatPrice(item.subtotal)}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-neutral-200 pt-3 space-y-1 text-sm">
                <div className="flex justify-between text-neutral-600">
                  <span>Subtotal</span>
                  <span>{formatPrice(selectedOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between text-neutral-600">
                  <span>Shipping</span>
                  <span>{formatPrice(selectedOrder.shipping)}</span>
                </div>

                {selectedOrder.discount > 0 && (
                  <div className="flex justify-between text-neutral-600">
                    <span>Discount {selectedOrder.coupon_code ? `(${selectedOrder.coupon_code})` : ''}</span>
                    <span>-{formatPrice(selectedOrder.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-neutral-900 pt-1">
                  <span>Total</span>
                  <span>{formatPrice(selectedOrder.total)}</span>
                </div>
              </div>

              {selectedOrder.notes && (
                <div>
                  <h3 className="text-sm font-semibold text-neutral-900 mb-1">Notes</h3>
                  <p className="text-sm text-neutral-700">{selectedOrder.notes}</p>
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-neutral-900 mb-2">Update Status</h3>
                {renderStatusSelect(selectedOrder)}
              </div>

              <div className="pt-2 border-t border-neutral-200">
                <Button
                  variant="outline"
                  onClick={() => handleDownloadPdf(selectedOrder)}
                  className="w-full"
                >
                  Download PDF
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export const dynamic = 'force-dynamic';