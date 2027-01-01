'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import {
  User,
  LogOut,
  Package,
  MapPin,
  Calendar,
  Mail,
  ChevronDown,
  Clock,
  CheckCircle,
  Truck,
  AlertCircle,
  Download,
  HelpCircle,
  type LucideIcon,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import AccountDeletionCard from '@/components/account/AccountDeletionCard';
import AddressBookSection, { type SavedAddress } from '@/components/account/AddressBookSection';
import {
  AccountProfileTabSkeleton,
  AccountOrdersTabSkeleton,
} from '@/components/ui/PageSkeletons';
import { formatPrice } from '@/lib/utils';
import toast from 'react-hot-toast';

interface OrderProduct {
  id: string;
  order_id: string;
  product_id?: string;
  variant_id?: string;
  product_name: string;
  product_image?: string | null;
  sku?: string | null;
  size?: string | null;
  color?: string | null;
  price: number;
  quantity: number;
  subtotal: number;
}

interface ShippingAddressSnapshot {
  name?: string;
  first_name?: string;
  last_name?: string;
  address_line1?: string;
  address_line2?: string;
  address?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  zipCode?: string;
  country?: string;
  phone?: string;
}

interface Order {
  id: string;
  order_number: string;
  user_id: string;
  status: 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded';
  payment_status: string;
  subtotal: number;
  shipping: number;
  tax: number;
  discount: number;
  total: number;
  shipping_address: ShippingAddressSnapshot | null;
  tracking_number?: string | null;
  estimated_delivery?: string | null;
  order_items: OrderProduct[];
  created_at: string;
  updated_at: string;
}

interface UserProfile {
  id: string;
  full_name?: string | null;
  email: string;
  phone?: string | null;
  created_at: string;
}

interface UserAddress {
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  phone?: string;
}

export default function UserAccountComponent() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [address, setAddress] = useState<UserAddress | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [activeTab, setActiveTab] = useState<'profile' | 'addresses' | 'orders'>('profile');
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);

  const [isLoadingProfile, setIsLoadingProfile] = useState(true);
  const [isLoadingOrders, setIsLoadingOrders] = useState(true);
  const [errorProfile, setErrorProfile] = useState<string | null>(null);
  const [errorOrders, setErrorOrders] = useState<string | null>(null);

  const [formattedMemberSince, setFormattedMemberSince] = useState<string>('');
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [ordersAttempt, setOrdersAttempt] = useState(0);

  const retryProfile = () => {
    setIsLoadingProfile(true);
    setErrorProfile(null);
    setProfileAttempt((n) => n + 1);
  };

  const retryOrders = () => {
    setIsLoadingOrders(true);
    setErrorOrders(null);
    setOrdersAttempt((n) => n + 1);
  };

  useEffect(() => {
    let cancelled = false;
    async function loadProfile() {
      try {
        const res = await fetch('/api/account/profile');
        const json = await res.json();
        if (cancelled) return;

        if (!json.success) {
          if (res.status === 401) {
            router.push('/login');
            return;
          }
          setErrorProfile(json.error || 'Failed to load profile');
          return;
        }

        const profData = json.data.profile;
        setProfile(profData);
        setAddress(json.data.address);

        if (profData?.created_at) {
          const d = new Date(profData.created_at);
          setFormattedMemberSince(
            d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })
          );
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorProfile(err instanceof Error ? err.message : 'Failed to fetch profile');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingProfile(false);
        }
      }
    }

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [router, profileAttempt]);

  useEffect(() => {
    let cancelled = false;
    async function loadOrders() {
      try {
        const res = await fetch('/api/account/orders');
        const json = await res.json();
        if (cancelled) return;

        if (!json.success) {
          setErrorOrders(json.error || 'Failed to load orders');
          return;
        }

        setOrders(json.data || []);
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorOrders(err instanceof Error ? err.message : 'Failed to fetch orders');
        }
      } finally {
        if (!cancelled) {
          setIsLoadingOrders(false);
        }
      }
    }

    void loadOrders();
    return () => {
      cancelled = true;
    };
  }, [ordersAttempt]);

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      const supabase = createClient();
      await supabase.auth.signOut();
      toast.success('Logged out successfully');
      router.push('/');
      router.refresh();
    } catch (err) {
      console.error('Logout error', err);
      router.push('/');
    }
  };

  const handleAddressesUpdated = (addresses: SavedAddress[]) => {
    const primary = addresses.find((a) => a.is_default) ?? addresses[0] ?? null;
    if (!primary) {
      setAddress(null);
      return;
    }
    setAddress({
      address_line1: primary.address_line1,
      address_line2: primary.address_line2 ?? undefined,
      city: primary.city,
      state: primary.state,
      postal_code: primary.postal_code,
      country: primary.country,
      phone: primary.phone,
    });
  };

  const getStatusConfig = (status: Order['status']) => {
    const configs: Record<
      string,
      { color: string; badge: string; icon: LucideIcon; label: string }
    > = {
      pending: {
        color: 'bg-yellow-50 border-yellow-200',
        badge: 'bg-yellow-100 text-yellow-800',
        icon: Clock,
        label: 'Pending',
      },
      confirmed: {
        color: 'bg-blue-50 border-blue-200',
        badge: 'bg-blue-100 text-blue-800',
        icon: CheckCircle,
        label: 'Confirmed',
      },
      processing: {
        color: 'bg-blue-50 border-blue-200',
        badge: 'bg-blue-100 text-blue-800',
        icon: Package,
        label: 'Processing',
      },
      shipped: {
        color: 'bg-purple-50 border-purple-200',
        badge: 'bg-purple-100 text-purple-800',
        icon: Truck,
        label: 'Shipped',
      },
      delivered: {
        color: 'bg-green-50 border-green-200',
        badge: 'bg-green-100 text-green-800',
        icon: CheckCircle,
        label: 'Delivered',
      },
      cancelled: {
        color: 'bg-red-50 border-red-200',
        badge: 'bg-red-100 text-red-800',
        icon: AlertCircle,
        label: 'Cancelled',
      },
      refunded: {
        color: 'bg-red-50 border-red-200',
        badge: 'bg-red-100 text-red-800',
        icon: AlertCircle,
        label: 'Refunded',
      },
    };
    return configs[status] || configs.pending;
  };

  const formatDateString = (dateString: string) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const handleDownloadInvoice = (order: Order) => {
    const invoiceWindow = window.open('', '_blank');
    if (!invoiceWindow) {
      toast.error('Please allow popups to download invoice');
      return;
    }

    const itemsHtml = (order.order_items || [])
      .map(
        (item) => `
      <tr>
        <td style="padding: 10px; border-bottom: 1px solid #eee;">
          <strong>${item.product_name}</strong>
          ${item.size ? `<br><small style="color:#666;">Size: ${item.size}</small>` : ''}
          ${item.color ? `<br><small style="color:#666;">Color: ${item.color}</small>` : ''}
        </td>
        <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: center;">${item.quantity}</td>
        <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: right;">${formatPrice(item.price)}</td>
        <td style="padding: 10px; border-bottom: 1px solid #eee; text-align: right;">${formatPrice(item.price * item.quantity)}</td>
      </tr>
    `
      )
      .join('');

    const shippingAddr: ShippingAddressSnapshot =
      typeof order.shipping_address === 'object' && order.shipping_address !== null
        ? order.shipping_address
        : {};

    const addressText = `
      ${shippingAddr.name || shippingAddr.first_name ? `${shippingAddr.name || `${shippingAddr.first_name} ${shippingAddr.last_name || ''}`}<br>` : ''}
      ${shippingAddr.address_line1 || shippingAddr.address || ''}<br>
      ${shippingAddr.city || ''}, ${shippingAddr.state || ''} ${shippingAddr.postal_code || shippingAddr.zipCode || ''}<br>
      ${shippingAddr.country || 'PK'}
    `;

    invoiceWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Invoice - ${order.order_number}</title>
          <style>
            body { font-family: 'Helvetica Neue', Arial, sans-serif; color: #111; padding: 40px; max-width: 800px; margin: 0 auto; }
            .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #ECD6C6; padding-bottom: 20px; margin-bottom: 30px; }
            .logo { font-size: 28px; font-weight: bold; letter-spacing: 2px; color: #111; }
            .invoice-title { font-size: 24px; font-weight: bold; text-align: right; color: #333; }
            .meta-grid { display: flex; justify-content: space-between; margin-bottom: 30px; }
            .meta-box h4 { margin: 0 0 8px 0; color: #666; font-size: 12px; text-transform: uppercase; }
            .table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
            .table th { background: #F0E6DD; padding: 12px; text-align: left; font-size: 12px; text-transform: uppercase; border-bottom: 2px solid #ddd; }
            .totals { margin-left: auto; width: 300px; }
            .totals row { display: flex; justify-content: space-between; padding: 6px 0; }
            .totals .grand-total { font-size: 18px; font-weight: bold; border-top: 2px solid #111; padding-top: 10px; margin-top: 6px; }
            .footer { margin-top: 50px; text-align: center; color: #888; font-size: 12px; border-top: 1px solid #eee; padding-top: 20px; }
            @media print {
              body { padding: 0; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div class="logo">MIVESSORA</div>
            <div class="invoice-title">INVOICE<br><small style="font-size:14px; font-weight:normal;">${order.order_number}</small></div>
          </div>
          <div class="meta-grid">
            <div class="meta-box">
              <h4>Billed / Shipped To</h4>
              <div>${addressText}</div>
            </div>
            <div class="meta-box" style="text-align: right;">
              <h4>Order Details</h4>
              <div>Date: ${formatDateString(order.created_at)}</div>
              <div>Status: ${order.status.toUpperCase()}</div>
              <div>Payment: ${order.payment_status.toUpperCase()}</div>
            </div>
          </div>
          <table class="table">
            <thead>
              <tr>
                <th>Item</th>
                <th style="text-align: center;">Qty</th>
                <th style="text-align: right;">Unit Price</th>
                <th style="text-align: right;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>
          <div class="totals">
            <div style="display:flex; justify-content:space-between; padding:4px 0;">
              <span>Subtotal:</span>
              <span>${formatPrice(order.subtotal)}</span>
            </div>
            <div style="display:flex; justify-content:space-between; padding:4px 0;">
              <span>Shipping:</span>
              <span>${formatPrice(order.shipping)}</span>
            </div>
            ${order.discount ? `<div style="display:flex; justify-content:space-between; padding:4px 0; color:green;"><span>Discount:</span><span>-${formatPrice(order.discount)}</span></div>` : ''}
            <div style="display:flex; justify-content:space-between; padding:10px 0 0 0; border-top:2px solid #111; font-weight:bold; font-size:16px;">
              <span>Grand Total:</span>
              <span>${formatPrice(order.total)}</span>
            </div>
          </div>
          <div class="footer">
            Thank you for shopping with MIVESSORA. For any questions, contact support@MIVESSORA.com
          </div>
          <script>
            window.onload = function() { window.print(); }
          </script>
        </body>
      </html>
    `);
    invoiceWindow.document.close();
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-neutral-50 to-neutral-100">
      {/* Header Banner - Task 6: bg-dusty-peach Background */}
      <div className="bg-dusty-peach text-neutral-900 border-b border-beige">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6">
            <div className="w-20 h-20 rounded-full bg-white flex items-center justify-center border-4 border-white shadow-sm flex-shrink-0">
              <User size={40} className="text-neutral-800" />
            </div>
            <div className="flex-1">
              <h1 className="text-3xl sm:text-4xl font-bold mb-1 text-neutral-900">
                {isLoadingProfile
                  ? 'Loading profile...'
                  : profile?.full_name || profile?.email?.split('@')[0] || 'Member'}
              </h1>
              <p className="text-neutral-700 text-sm sm:text-base font-medium">
                {formattedMemberSince ? `Member since ${formattedMemberSince}` : 'MIVESSORA Customer'}
              </p>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium transition-colors shadow-sm"
            >
              <LogOut size={18} />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Tab Navigation */}
        <div className="flex gap-2 mb-6 bg-white rounded-lg p-1 shadow-sm border border-neutral-200">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex-1 px-4 py-3 rounded-lg font-medium transition-all ${
              activeTab === 'profile'
                ? 'bg-primary-blue border border-deeper-blue text-deep-ocean shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <span className="flex items-center justify-center gap-2">
              <User size={18} aria-hidden="true" />
              <span>Profile</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('addresses')}
            className={`flex-1 px-4 py-3 rounded-lg font-medium transition-all ${
              activeTab === 'addresses'
                ? 'bg-primary-blue border border-deeper-blue text-deep-ocean shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <span className="flex items-center justify-center gap-2">
              <MapPin size={18} aria-hidden="true" />
              <span>Addresses</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`flex-1 px-4 py-3 rounded-lg font-medium transition-all ${
              activeTab === 'orders'
                ? 'bg-primary-blue border border-deeper-blue text-deep-ocean shadow-sm'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <span className="flex items-center justify-center gap-2">
              <Package size={18} aria-hidden="true" />
              <span>Orders</span>
              <Badge className="ml-1 bg-neutral-200 text-neutral-800">
                {isLoadingOrders ? '...' : orders.length}
              </Badge>
            </span>
          </button>
        </div>

        {/* Profile Tab */}
        {activeTab === 'profile' && (
          <div>
            {isLoadingProfile ? (
              <AccountProfileTabSkeleton />
            ) : errorProfile ? (
              <div
                role="alert"
                className="p-6 bg-red-50 text-red-800 rounded-xl border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <p>{errorProfile}</p>
                <Button size="sm" onClick={retryProfile}>
                  Retry
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Contact Information */}
                <Card className="hover:shadow-md transition-shadow border-neutral-200">
                  <CardHeader className="bg-neutral-50 border-b border-neutral-200">
                    <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                      <Mail size={20} className="text-neutral-600" />
                      Contact Information
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-6 space-y-5">
                    <div>
                      <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                        Full Name
                      </p>
                      <p className="text-neutral-900 font-medium mt-1">
                        {profile?.full_name || 'Not provided'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                        Email
                      </p>
                      <p className="text-neutral-900 font-medium mt-1">{profile?.email}</p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                        Phone
                      </p>
                      <p className="text-neutral-900 font-medium mt-1">
                        {profile?.phone || address?.phone || 'Not provided'}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                {/* Shipping Address */}
                <Card className="hover:shadow-md transition-shadow border-neutral-200">
                  <CardHeader className="bg-neutral-50 border-b border-neutral-200">
                    <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                      <MapPin size={20} className="text-neutral-600" aria-hidden="true" />
                      Saved Shipping Address
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-6 space-y-5">
                    <div>
                      <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                        Address
                      </p>
                      <p className="text-neutral-900 font-medium mt-1">
                        {address?.address_line1
                          ? `${address.address_line1}${address.address_line2 ? `, ${address.address_line2}` : ''}`
                          : 'Not provided'}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                          City
                        </p>
                        <p className="text-neutral-900 font-medium mt-1">{address?.city || 'Not provided'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                          State
                        </p>
                        <p className="text-neutral-900 font-medium mt-1">{address?.state || 'Not provided'}</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                          ZIP / Postal Code
                        </p>
                        <p className="text-neutral-900 font-medium mt-1">{address?.postal_code || 'Not provided'}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                          Country
                        </p>
                        <p className="text-neutral-900 font-medium mt-1">{address?.country || 'PK'}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setActiveTab('addresses')}
                    >
                      Manage Saved Addresses
                    </Button>
                  </CardContent>
                </Card>

                <div className="md:col-span-2">
                  <AccountDeletionCard />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Addresses Tab */}
        {activeTab === 'addresses' && (
          <AddressBookSection onAddressesUpdated={handleAddressesUpdated} />
        )}

        {/* Orders Tab */}
        {activeTab === 'orders' && (
          <div>
            {isLoadingOrders ? (
              <AccountOrdersTabSkeleton />
            ) : errorOrders ? (
              <div
                role="alert"
                className="p-6 bg-red-50 text-red-800 rounded-xl border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <p>{errorOrders}</p>
                <Button size="sm" onClick={retryOrders}>
                  Retry
                </Button>
              </div>
            ) : orders.length === 0 ? (
              <Card className="p-12 text-center border-neutral-200">
                <Package size={48} className="mx-auto mb-4 text-neutral-400" />
                <h3 className="text-xl font-bold text-neutral-900 mb-1">No orders yet</h3>
                <p className="text-neutral-600 mb-6">
                  You haven&apos;t placed any orders with your account yet.
                </p>
                <Link href="/products">
                  <Button size="lg" className="bg-primary-blue hover:bg-deeper-blue text-deep-ocean border border-deeper-blue">
                    Shop Collection
                  </Button>
                </Link>
              </Card>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => {
                  const statusConfig = getStatusConfig(order.status);
                  const StatusIcon = statusConfig.icon;
                  const isExpanded = expandedOrder === order.id;

                  const shippingAddr: ShippingAddressSnapshot =
                    typeof order.shipping_address === 'object' && order.shipping_address !== null
                      ? order.shipping_address
                      : {};

                  return (
                    <Card
                      key={order.id}
                      className={`hover:shadow-md transition-all border-l-4 border-neutral-200 ${
                        order.status === 'delivered'
                          ? 'border-l-green-500'
                          : order.status === 'shipped'
                          ? 'border-l-purple-500'
                          : order.status === 'processing' || order.status === 'confirmed'
                          ? 'border-l-blue-500'
                          : order.status === 'pending'
                          ? 'border-l-yellow-500'
                          : 'border-l-red-500'
                      }`}
                    >
                      {/* Order Header */}
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        className={`w-full text-left p-4 sm:p-6 cursor-pointer transition-colors ${statusConfig.color} border-b border-neutral-200`}
                        onClick={() => setExpandedOrder(isExpanded ? null : order.id)}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-3 mb-2 flex-wrap">
                              <h3 className="text-lg sm:text-xl font-bold text-neutral-900">
                                {order.order_number}
                              </h3>
                              <Badge className={statusConfig.badge}>
                                <StatusIcon size={14} className="mr-1" />
                                {statusConfig.label}
                              </Badge>
                            </div>
                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-sm text-neutral-600">
                              <span className="flex items-center gap-1">
                                <Calendar size={16} />
                                {formatDateString(order.created_at)}
                              </span>
                              <span className="hidden sm:inline">•</span>
                              <span>{(order.order_items || []).length} item(s)</span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between sm:justify-end gap-4">
                            <div className="text-left sm:text-right">
                              <p className="text-xs text-neutral-500 font-medium uppercase tracking-wider">Order Total</p>
                              <p className="text-xl sm:text-2xl font-bold text-neutral-900">
                                {formatPrice(order.total)}
                              </p>
                            </div>
                            <ChevronDown
                              size={24}
                              aria-hidden="true"
                              className={`text-neutral-600 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                        </div>
                      </button>

                      {/* Order Details - Expanded */}
                      {isExpanded && (
                        <div className="p-4 sm:p-6 space-y-6 bg-white">
                          {/* Products Line Items */}
                          <div>
                            <h4 className="font-bold text-neutral-900 mb-4 text-base sm:text-lg">
                              Items Ordered
                            </h4>
                            <div className="space-y-3">
                              {(order.order_items || []).map((product) => (
                                <div
                                  key={product.id}
                                  className="flex gap-4 p-4 bg-neutral-50 rounded-xl border border-neutral-200 items-center"
                                >
                                  <div className="relative w-16 h-16 sm:w-20 sm:h-20 flex-shrink-0 bg-neutral-200 rounded-lg overflow-hidden border border-neutral-300">
                                    {product.product_image ? (
                                      <Image
                                        src={product.product_image}
                                        alt={product.product_name || 'Ordered product'}
                                        fill
                                        sizes="80px"
                                        className="object-cover"
                                      />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-neutral-400">
                                        <Package size={24} />
                                      </div>
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <h5 className="font-semibold text-neutral-900 truncate text-sm sm:text-base">
                                      {product.product_name}
                                    </h5>
                                    <div className="text-xs sm:text-sm text-neutral-600 mt-1 space-y-0.5">
                                      {product.size && <p>Size: {product.size}</p>}
                                      {product.color && <p>Color: {product.color}</p>}
                                      <p>Quantity: {product.quantity}</p>
                                    </div>
                                  </div>
                                  <div className="text-right flex-shrink-0">
                                    <p className="font-bold text-neutral-900 text-sm sm:text-base">
                                      {formatPrice(product.price * product.quantity)}
                                    </p>
                                    <p className="text-xs text-neutral-500">
                                      {formatPrice(product.price)} each
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Shipping & Tracking Information */}
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="bg-blue-50/60 p-4 rounded-xl border border-blue-200">
                              <h4 className="font-bold text-neutral-900 mb-3 flex items-center gap-2 text-sm sm:text-base">
                                <MapPin size={18} className="text-blue-600" />
                                Shipping Address
                              </h4>
                              <div className="text-sm text-neutral-700 leading-relaxed">
                                {shippingAddr.name && (
                                  <p className="font-semibold text-neutral-900">{shippingAddr.name}</p>
                                )}
                                {shippingAddr.first_name && (
                                  <p className="font-semibold text-neutral-900">
                                    {shippingAddr.first_name} {shippingAddr.last_name || ''}
                                  </p>
                                )}
                                <p>{shippingAddr.address_line1 || shippingAddr.address || 'Address not specified'}</p>
                                {shippingAddr.address_line2 && <p>{shippingAddr.address_line2}</p>}
                                <p>
                                  {shippingAddr.city || ''}
                                  {shippingAddr.state ? `, ${shippingAddr.state}` : ''}{' '}
                                  {shippingAddr.postal_code || shippingAddr.zipCode || ''}
                                </p>
                                <p>{shippingAddr.country || 'PK'}</p>
                                {shippingAddr.phone && (
                                  <p className="mt-1 text-xs text-neutral-600">Phone: {shippingAddr.phone}</p>
                                )}
                              </div>
                            </div>

                            <div className="bg-purple-50/60 p-4 rounded-xl border border-purple-200">
                              <h4 className="font-bold text-neutral-900 mb-3 flex items-center gap-2 text-sm sm:text-base">
                                <Truck size={18} className="text-purple-600" />
                                Tracking Information
                              </h4>
                              {order.tracking_number ? (
                                <div className="text-sm text-neutral-700 space-y-2">
                                  <div>
                                    <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                                      Tracking Number
                                    </span>
                                    <p className="font-mono font-bold text-neutral-900 mt-0.5">
                                      {order.tracking_number}
                                    </p>
                                  </div>
                                  {order.estimated_delivery && (
                                    <div>
                                      <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                                        Estimated Delivery
                                      </span>
                                      <p className="font-bold text-neutral-900 mt-0.5">
                                        {formatDateString(order.estimated_delivery)}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="py-2 text-sm text-neutral-600">
                                  <p className="font-medium text-neutral-800">Not yet shipped</p>
                                  <p className="text-xs text-neutral-500 mt-1">
                                    Tracking info will appear here once your package is dispatched.
                                  </p>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Action Buttons */}
                          <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-neutral-200">
                            <Button
                              variant="outline"
                              onClick={() => handleDownloadInvoice(order)}
                              icon={<Download size={18} />}
                              className="flex-1"
                            >
                              Download Invoice
                            </Button>
                            <Link href="/contact" className="flex-1">
                              <Button
                                variant="outline"
                                icon={<HelpCircle size={18} />}
                                fullWidth
                              >
                                Need Help?
                              </Button>
                            </Link>
                          </div>
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
