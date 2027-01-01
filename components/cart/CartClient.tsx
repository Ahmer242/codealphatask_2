'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { AnimatePresence, LazyMotion, domAnimation, m } from 'framer-motion';
import { Trash2, Plus, Minus, ShoppingBag, ArrowRight } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { announcePolite } from '@/lib/a11y/announcer';
import { useCartStore } from '@/store/cartStore';
import { MAX_CART_LINE_QTY } from '@/lib/cart-contract';
import { FREE_SHIPPING_THRESHOLD } from '@/lib/constants/config';
import { formatPrice, getProductSlug, getProductImage } from '@/lib/utils';
import { useProducts } from '@/lib/hooks/useProducts';
import { useSSRReducedMotion } from '@/hooks/useReducedMotion';
import toast from 'react-hot-toast';

export default function CartClient() {
  const {
    cartLines,
    items,
    serverCartLoaded,
    isSyncingCart,
    stockWarnings,
    priceChanges,
    syncWithServer,
    removeItem,
    updateQuantity,
    getSubtotal,
    getShipping,
    getTotalPrice,
  } = useCartStore();
  const { products, error: productsError, retry: retryProducts } = useProducts();
  const reduceMotion = useSSRReducedMotion();

  useEffect(() => {
    if (cartLines.length > 0 && !serverCartLoaded) {
      void syncWithServer();
    }
  }, [cartLines.length, serverCartLoaded, syncWithServer]);

  const handleRemoveItem = (itemId: string) => {
    removeItem(itemId);
    toast.success('Item removed from cart');
  };

  const handleUpdateQuantity = (itemId: string, newQuantity: number) => {
    if (newQuantity < 1) {
      handleRemoveItem(itemId);
      return;
    }
    const item = items.find((i) => i.id === itemId);
    if (item) {
      const stockLimit = item.variant?.inventory_count || 0;
      const effectiveMax = Math.min(MAX_CART_LINE_QTY, stockLimit);
      if (newQuantity > stockLimit) {
        const message = `Only ${stockLimit} left for ${item.product.name}`;
        announcePolite(message);
        toast.error(message);
        return;
      }
      if (newQuantity > effectiveMax) {
        const message = `Maximum ${MAX_CART_LINE_QTY} units allowed per item`;
        announcePolite(message);
        toast.error(message);
        return;
      }
    }
    updateQuantity(itemId, newQuantity);
  };

  if (items.length === 0 && (isSyncingCart || (cartLines.length > 0 && !serverCartLoaded))) {
    return (
      <div className="min-h-screen bg-ivory py-12 sm:py-16 md:py-20">
        <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-2xl mx-auto text-center space-y-4">
            <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900">Loading your cart...</h1>
            <p className="text-sm sm:text-base text-neutral-600">
              Verifying current prices and stock availability.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="min-h-screen bg-ivory py-8 sm:py-12 md:py-16">
        <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto">
            <Card className="p-6 sm:p-8 md:p-12">
              <div className="text-center">
                <ShoppingBag className="mx-auto h-12 sm:h-14 md:h-16 w-12 sm:w-14 md:w-16 text-neutral-600 mb-3 sm:mb-4" aria-hidden="true" />
                <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-neutral-900 mb-2">Your cart is empty</h1>
                <p className="text-xs sm:text-sm md:text-base text-neutral-600 mb-6 sm:mb-8">
                  Looks like you haven&apos;t added any items to your cart yet.
                </p>
                <Link
                  href="/products"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary-blue border border-deeper-blue px-6 py-2.5 text-xs sm:text-sm md:text-base font-medium text-deep-ocean hover:bg-deeper-blue transition-colors"
                >
                  <ArrowRight size={18} aria-hidden="true" />
                  Continue Shopping
                </Link>
              </div>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  const subtotal = getSubtotal();
  const shipping = getShipping();

  const total = getTotalPrice();

  return (
    <LazyMotion features={domAnimation}>
      <div className="min-h-screen bg-ivory py-6 sm:py-8 md:py-12">
      <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-6 md:mb-8">Shopping Cart</h1>

          {productsError ? (
            <div
              role="alert"
              className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <p className="text-sm text-amber-900">{productsError}</p>
              <button
                type="button"
                onClick={retryProducts}
                className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-primary-blue border border-deeper-blue px-4 py-2 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition-colors"
              >
                Retry
              </button>
            </div>
          ) : null}

          {stockWarnings.length > 0 || priceChanges.length > 0 ? (
            <div
              role="status"
              aria-live="polite"
              className="mb-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 space-y-1"
            >
              {priceChanges.map((change) => (
                <p key={`price-${change.variantId}`}>
                  {change.message}
                </p>
              ))}
              {stockWarnings.map((warning) => (
                <p key={`stock-${warning.variantId}`}>
                  {warning.message}
                </p>
              ))}
            </div>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-8">
            {/* Cart Items */}
            <div className="lg:col-span-2">
              <Card className="p-4 sm:p-6">
                <div className="space-y-4 sm:space-y-6">
                  <AnimatePresence>
                    {items.map((item) => (
                      <m.div
                        key={item.id}
                        initial={false}
                        animate={reduceMotion ? undefined : { opacity: 1, height: 'auto' }}
                        exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                        className="flex flex-col xs:flex-row gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-neutral-200 last:border-0"
                      >
                        {/* Product Image */}
                        <Link
                          href={`/products/${getProductSlug(item.product)}`}
                          aria-label={`View ${item.product.name}`}
                          className="relative w-full xs:w-20 sm:w-24 h-32 xs:h-20 sm:h-24 flex-shrink-0 bg-neutral-100 rounded-lg overflow-hidden"
                        >
                          {(() => {
                            const image = getProductImage(item.product, products);
                            return (
                              <Image
                                src={image?.url || '/placeholder.png'}
                                alt={image?.alt || item.product.name}
                                fill
                                className="object-cover"
                                sizes="(max-width: 640px) 100vw, 96px"
                                placeholder={image?.blurDataUrl ? 'blur' : 'empty'}
                                blurDataURL={image?.blurDataUrl}
                              />
                            );
                          })()}
                        </Link>

                        {/* Product Info */}
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <Link href={`/products/${getProductSlug(item.product)}`}>
                              <h2 className="font-semibold text-sm sm:text-base text-neutral-900 hover:text-neutral-700 mb-1 line-clamp-2">
                                {item.product.name}
                              </h2>
                            </Link>
                            <p className="text-xs sm:text-sm text-neutral-600 mb-2">{item.product.brand}</p>
                            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-neutral-600">
                              <span>Size: {item.variant.size}</span>
                              {item.variant.color && (
                                <>
                                  <span>•</span>
                                  <span>Color: {item.variant.color}</span>
                                </>
                              )}
                              {item.variant.inventory_count > 0 &&
                              item.variant.inventory_count <= (item.variant.low_stock_threshold ?? 5) ? (
                                <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                                  Only {item.variant.inventory_count} left
                                </span>
                              ) : null}
                            </div>
                          </div>

                          {/* Mobile: Quantity Controls Below */}
                          <div className="xs:hidden mt-3 pt-3 border-t border-neutral-200 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleUpdateQuantity(item.id, item.quantity - 1)}
                                className="min-w-[44px] min-h-[44px] rounded-lg border-2 border-neutral-300 hover:border-neutral-900 transition-colors flex items-center justify-center"
                                aria-label={`Decrease quantity of ${item.product.name}`}
                              >
                                <Minus size={14} aria-hidden="true" />
                              </button>
                              <span className="w-6 text-center text-sm font-medium" aria-label={`Quantity: ${item.quantity}`}>{item.quantity}</span>
                              <button
                                type="button"
                                onClick={() => handleUpdateQuantity(item.id, item.quantity + 1)}
                                disabled={
                                  item.quantity >=
                                  Math.min(MAX_CART_LINE_QTY, item.variant?.inventory_count || 0)
                                }
                                className={`min-w-[44px] min-h-[44px] rounded-lg border-2 transition-colors flex items-center justify-center ${
                                  item.quantity >=
                                  Math.min(MAX_CART_LINE_QTY, item.variant?.inventory_count || 0)
                                    ? 'border-neutral-200 text-neutral-600 opacity-50 cursor-not-allowed'
                                    : 'border-neutral-300 hover:border-neutral-900'
                                }`}
                                aria-label={`Increase quantity of ${item.product.name}`}
                              >
                                <Plus size={14} aria-hidden="true" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(item.id)}
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-red-600 hover:text-red-700 transition-colors p-2 rounded-lg"
                              aria-label={`Remove ${item.product.name} from cart`}
                            >
                              <Trash2 size={18} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {/* Desktop: Quantity & Price */}
                        <div className="hidden xs:flex flex-col items-end justify-between gap-2">
                          <p className="font-bold text-sm sm:text-base text-neutral-900">
                            {formatPrice(item.variant.price * item.quantity)}
                          </p>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleUpdateQuantity(item.id, item.quantity - 1)}
                              className="min-w-[44px] min-h-[44px] rounded-lg border-2 border-neutral-300 hover:border-neutral-900 transition-colors flex items-center justify-center"
                              aria-label={`Decrease quantity of ${item.product.name}`}
                            >
                              <Minus size={14} aria-hidden="true" />
                            </button>
                            <span className="w-8 text-center font-medium text-sm" aria-label={`Quantity: ${item.quantity}`}>{item.quantity}</span>
                            <button
                              type="button"
                              onClick={() => handleUpdateQuantity(item.id, item.quantity + 1)}
                              disabled={
                                item.quantity >=
                                Math.min(MAX_CART_LINE_QTY, item.variant?.inventory_count || 0)
                              }
                              className={`min-w-[44px] min-h-[44px] rounded-lg border-2 transition-colors flex items-center justify-center ${
                                item.quantity >=
                                Math.min(MAX_CART_LINE_QTY, item.variant?.inventory_count || 0)
                                  ? 'border-neutral-200 text-neutral-600 opacity-50 cursor-not-allowed'
                                  : 'border-neutral-300 hover:border-neutral-900'
                              }`}
                              aria-label={`Increase quantity of ${item.product.name}`}
                            >
                              <Plus size={14} aria-hidden="true" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-red-600 hover:text-red-700 transition-colors p-2 rounded-lg"
                            aria-label={`Remove ${item.product.name} from cart`}
                          >
                            <Trash2 size={18} aria-hidden="true" />
                          </button>
                        </div>
                      </m.div>
                    ))}
                  </AnimatePresence>
                </div>
              </Card>

              {/* Continue Shopping */}
              <div className="mt-4 sm:mt-6">
                <Link
                  href="/products"
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border-2 border-crystal-silver px-6 py-2.5 text-xs sm:text-sm font-medium text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40 transition-colors"
                >
                  <ArrowRight size={18} aria-hidden="true" />
                  Continue Shopping
                </Link>
              </div>
            </div>

            {/* Order Summary */}
            <div className="lg:sticky lg:top-6 h-fit">
              <Card className="p-4 sm:p-6">
                <h2 className="text-lg sm:text-xl font-bold text-neutral-900 mb-4 sm:mb-6">Order Summary</h2>

                <div className="space-y-3 sm:space-y-4 mb-4 sm:mb-6">
                  <div className="flex items-center justify-between text-xs sm:text-sm text-neutral-700">
                    <span>Subtotal</span>
                    <span className="font-medium">{formatPrice(subtotal)}</span>
                  </div>

                  <div className="flex items-center justify-between text-xs sm:text-sm text-neutral-700">
                    <span>Shipping</span>
                    <span className="font-medium">
                      {shipping === 0 ? 'Free' : formatPrice(shipping)}
                    </span>
                  </div>


                  <div className="border-t border-neutral-200 pt-3 sm:pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm sm:text-base font-bold text-neutral-900">Total</span>
                      <span className="text-xl sm:text-2xl font-bold text-neutral-900">{formatPrice(total)}</span>
                    </div>
                  </div>
                </div>

                {subtotal < FREE_SHIPPING_THRESHOLD && (
                  <div className="mb-4 sm:mb-6 p-3 bg-ice-blue border border-crystal-silver rounded-lg">
                    <p className="text-xs sm:text-sm text-deep-ocean">
                      Add {formatPrice(FREE_SHIPPING_THRESHOLD - subtotal)} more for free shipping!
                    </p>
                    <div className="mt-2 h-2 bg-soft-blue rounded-full overflow-hidden">
                      <div
                        className="h-full bg-deeper-blue transition-all duration-300"
                        style={{ width: `${Math.min((subtotal / FREE_SHIPPING_THRESHOLD) * 100, 100)}%` }}
                      />
                    </div>
                  </div>
                )}

                <Link
                  href="/checkout"
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-primary-blue border border-deeper-blue px-8 py-3 text-xs sm:text-sm md:text-base font-medium text-deep-ocean hover:bg-deeper-blue transition-colors"
                >
                  <ArrowRight size={18} aria-hidden="true" />
                  Proceed to Checkout
                </Link>

                <p className="text-xs text-center text-neutral-600 mt-3 sm:mt-4">
                  Secure checkout powered by Safepay
                </p>
              </Card>
            </div>
          </div>
        </div>
      </div>
      </div>
    </LazyMotion>
  );
}
