'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Heart,
  Share2,
  ShoppingCart,
  Truck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import Breadcrumbs from '@/components/seo/Breadcrumbs';
import Button from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import ProductPrice from '@/components/product/ProductPrice';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_COST } from '@/lib/constants/config';
import { trackEcommerceEvent } from '@/lib/analytics/ecommerce';
import type { ApprovedProductReview } from '@/lib/supabase/db';
import type { BreadcrumbEntry } from '@/lib/structured-data';
import { formatPrice } from '@/lib/utils';
import { addToWishlist, isInWishlist, removeFromWishlist } from '@/lib/wishlistUtils';
import { useCartStore, type Product as CartProduct } from '@/store/cartStore';

const emptySubscribe = () => () => {};

const DELIVERY_ESTIMATES_PK: Array<{ city: string; window: string }> = [
  { city: 'Lahore', window: '1–2 business days' },
  { city: 'Karachi', window: '2–3 business days' },
  { city: 'Islamabad / Rawalpindi', window: '2–3 business days' },
  { city: 'Faisalabad', window: '2–4 business days' },
  { city: 'Multan', window: '2–4 business days' },
  { city: 'Peshawar', window: '3–4 business days' },
  { city: 'Quetta', window: '3–5 business days' },
  { city: 'Other Pakistan Cities', window: '3–5 business days' },
];

interface ProductImage {
  id: string;
  url: string;
  alt: string;
  width: number;
  height: number;
  blurDataUrl: string;
  position: number;
  isPrimary: boolean;
}

interface Product extends CartProduct {
  compare_price?: number | null;
  compare_at_price?: number | null;
  images: ProductImage[];
  short_desc?: string | null;
  benefits?: string[] | null;
  ingredients?: string | null;
  how_to_use?: string | null;
  skin_types?: string[] | null;
  volume?: string | null;
  ph?: string | null;
  shelf_life?: string | null;
  certifications?: string[] | null;
  warnings?: string | null;
}

interface Variant {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color?: string;
  price: number;
  compare_price?: number | null;
  compare_at_price?: number | null;
  inventory_count: number;
  is_available: boolean;
}

function ownerVerifiedText(value: string | null | undefined, field: string): string {
  return value?.trim() || `[OWNER TO VERIFY: ${field}]`;
}

function ownerVerifiedList(value: string[] | null | undefined, field: string): string[] {
  const entries = value?.map((entry) => entry.trim()).filter(Boolean) ?? [];
  return entries.length > 0 ? entries : [`[OWNER TO VERIFY: ${field}]`];
}

function safeImageUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return '/placeholder.png';
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:') || rawUrl.startsWith('file:')) {
    return '/placeholder.png';
  }
  return rawUrl;
}

export default function ProductDetailClient({
  product: initialProduct,
  variants: initialVariants,
  breadcrumbs = [],
  reviews = [],
  reviewsSlot,
  relatedSlot,
}: {
  product: Product | null;
  variants: Variant[];
  breadcrumbs?: BreadcrumbEntry[];
  reviews?: ApprovedProductReview[];
  reviewsSlot?: ReactNode;
  relatedSlot?: ReactNode;
}) {
  const product = initialProduct;
  const productVariants = initialVariants || [];
  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedSizeState, setSelectedSizeState] = useState<string>('');
  const [selectedCity, setSelectedCity] = useState<string>(DELIVERY_ESTIMATES_PK[0].city);
  const [isZoomModalOpen, setIsZoomModalOpen] = useState(false);
  const [isZoomMagnified, setIsZoomMagnified] = useState(false);
  const [showStickyMobileBar, setShowStickyMobileBar] = useState(false);

  const sizeButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const primaryCtaRef = useRef<HTMLDivElement | null>(null);
  const zoomTriggerRef = useRef<HTMLButtonElement | null>(null);
  const zoomCloseRef = useRef<HTMLButtonElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const { addItem } = useCartStore();
  const viewedProductRef = useRef<string | null>(null);
  const cartItems = useCartStore((s) => s.items);
  const storeWishlist = useCartStore((s) => s.wishlist);

  const activeVariants = (productVariants || []).filter((v) => v.is_available !== false);
  const availableSizes = Array.from(new Set(activeVariants.map((v) => v.size))).filter(Boolean).sort();
  const selectedSize =
    selectedSizeState && availableSizes.includes(selectedSizeState)
      ? selectedSizeState
      : (availableSizes[0] ?? '');
  const setSelectedSize = (nextSize: string) => setSelectedSizeState(nextSize);

  // Show sticky mobile bar only after scrolling past primary CTA.
  useEffect(() => {
    const target = primaryCtaRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;

    let isCtaVisible = true;
    const syncBar = () => {
      setShowStickyMobileBar(!isCtaVisible && window.scrollY > 200);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          isCtaVisible = entry.isIntersecting;
          syncBar();
        }
      },
      { threshold: 0.1 },
    );
    observer.observe(target);
    window.addEventListener('scroll', syncBar, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', syncBar);
    };
  }, [product?.id]);

  // Accessible Escape handling & focus management for gallery zoom lightbox.
  useEffect(() => {
    if (!isZoomModalOpen) return;
    requestAnimationFrame(() => zoomCloseRef.current?.focus());

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsZoomModalOpen(false);
        setIsZoomMagnified(false);
        requestAnimationFrame(() => zoomTriggerRef.current?.focus());
      } else if (event.key === 'ArrowRight' && product?.images?.length) {
        setSelectedImage((prev) => (prev + 1) % product.images.length);
      } else if (event.key === 'ArrowLeft' && product?.images?.length) {
        setSelectedImage((prev) => (prev - 1 + product.images.length) % product.images.length);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isZoomModalOpen, product?.images?.length]);

  const selectedVariant = productVariants.find((v) => v.size === selectedSize);
  const existingCartItem = selectedVariant
    ? cartItems.find(
        (item) =>
          item.product.id === product?.id &&
          (item.variant.id === selectedVariant.id || item.variant.size === selectedVariant.size),
      )
    : null;
  const currentQtyInCart = existingCartItem?.quantity || 0;
  const remainingStock = selectedVariant
    ? Math.max(0, selectedVariant.inventory_count - currentQtyInCart)
    : null;
  const isOutOfStock = selectedVariant
    ? !selectedVariant.is_available ||
      selectedVariant.inventory_count < 1 ||
      currentQtyInCart >= selectedVariant.inventory_count
    : false;

  const activePrice = Number(selectedVariant?.price ?? product?.base_price ?? 0);
  const rawComparePrice =
    selectedVariant?.compare_price ??
    selectedVariant?.compare_at_price ??
    product?.compare_price ??
    product?.compare_at_price ??
    null;
  const activeComparePrice =
    rawComparePrice !== null && Number(rawComparePrice) > activePrice
      ? Number(rawComparePrice)
      : null;

  useEffect(() => {
    if (!mounted || !product || viewedProductRef.current === product.id) return;
    viewedProductRef.current = product.id;
    trackEcommerceEvent('view_item', {
      value: Number(activePrice || product.base_price || 0),
      items: [
        {
          item_id: selectedVariant?.id || product.id,
          item_name: product.name,
          item_variant: selectedVariant?.size || selectedSize || undefined,
          price: Number(activePrice || product.base_price || 0),
          quantity: 1,
        },
      ],
    });
  }, [mounted, product, selectedVariant, selectedSize, activePrice]);

  const handleAddToCart = () => {
    if (!product || isOutOfStock) return;
    const chosenVariant: Variant = productVariants.find((v) => v.size === selectedSize) ?? {
      id: `${product.id}-default`,
      product_id: product.id,
      sku: `${product.id}-DEFAULT`,
      size: selectedSize || 'One Size',
      price: product.base_price,
      inventory_count: 0,
      is_available: false,
    };

    addItem(product, chosenVariant, 1);
    trackEcommerceEvent('add_to_cart', {
      value: Number(chosenVariant.price || 0),
      items: [
        {
          item_id: chosenVariant.id,
          item_name: product.name,
          item_variant: chosenVariant.size,
          price: Number(chosenVariant.price || 0),
          quantity: 1,
        },
      ],
    });
    toast.success(`${product.name} added to cart!`);
  };

  const inWishlist =
    mounted &&
    Boolean(
      product && (storeWishlist.some((w) => w.product?.id === product.id) || isInWishlist(product.id)),
    );

  const handleToggleWishlist = () => {
    if (!product) return;
    if (inWishlist) {
      removeFromWishlist(product.id);
    } else {
      addToWishlist(product);
    }
  };

  const handleShare = async () => {
    if (!product || typeof window === 'undefined') return;
    const shareUrl = window.location.href;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${product.name} | MIVESSORA`,
          text: product.short_desc?.trim() || product.name,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success('Product link copied!');
    } catch {
      toast.error('Unable to copy link automatically.');
    }
  };

  const handleSizeKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (availableSizes.length < 2) return;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % availableSizes.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + availableSizes.length) % availableSizes.length;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      setSelectedSize(availableSizes[nextIndex]);
      sizeButtonRefs.current[nextIndex]?.focus();
    }
  };

  const images = product?.images ?? [];
  const totalImages = images.length;
  const goToPreviousImage = () => {
    if (totalImages < 2) return;
    setSelectedImage((prev) => (prev - 1 + totalImages) % totalImages);
  };
  const goToNextImage = () => {
    if (totalImages < 2) return;
    setSelectedImage((prev) => (prev + 1) % totalImages);
  };

  const handleGalleryKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goToPreviousImage();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goToNextImage();
    }
  };

  const handleGalleryTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = event.changedTouches[0]?.clientX ?? null;
  };

  const handleGalleryTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartXRef.current === null || totalImages < 2) return;
    const endX = event.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) > 40) {
      if (delta < 0) goToNextImage();
      else goToPreviousImage();
    }
  };

  if (!product) {
    return (
      <div className="min-h-screen bg-ivory flex items-center justify-center p-4 sm:p-6">
        <Card className="p-8 sm:p-12 text-center w-full max-w-md">
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 mb-3 sm:mb-4">Product Not Found</h1>
          <p className="text-sm sm:text-base text-neutral-600 mb-4 sm:mb-6">
            The product you&apos;re looking for doesn&apos;t exist.
          </p>
          <Link
            href="/products"
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-primary-blue border border-deeper-blue px-6 py-2.5 text-base font-medium text-deep-ocean hover:bg-deeper-blue transition-colors"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            Back to Products
          </Link>
        </Card>
      </div>
    );
  }

  const currentImage = images[selectedImage];
  const currentImageUrl = safeImageUrl(currentImage?.url);
  const currentImageAlt =
    currentImage?.alt?.trim() || `${product.name}${selectedSize ? ` - ${selectedSize}` : ''}`;

  const averageRating =
    reviews.length > 0
      ? Number((reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1))
      : null;

  const selectedCityEstimate =
    DELIVERY_ESTIMATES_PK.find((item) => item.city === selectedCity) ?? DELIVERY_ESTIMATES_PK[0];
  const qualifiesFreeShipping = activePrice >= FREE_SHIPPING_THRESHOLD;

  return (
    <div className="min-h-screen bg-ivory pb-24 md:pb-0">
      <div className="w-full px-3 sm:px-4 md:px-6 py-6 sm:py-8 md:py-12">
        <div className="max-w-7xl mx-auto">
          <Breadcrumbs items={breadcrumbs} className="mb-4 sm:mb-6" />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 md:gap-12">
            {/* Gallery column: swipe, keyboard Left/Right on gallery controls, prev/next, zoom lightbox */}
            <div className="order-1 md:order-1">
              <div
                onTouchStart={handleGalleryTouchStart}
                onTouchEnd={handleGalleryTouchEnd}
                aria-label={`${product.name} image gallery`}
                className="group relative aspect-square bg-neutral-100 rounded-lg sm:rounded-xl md:rounded-2xl overflow-hidden mb-3 sm:mb-4"
              >
                <Image
                  src={currentImageUrl}
                  alt={currentImageAlt}
                  fill
                  className="object-cover"
                  priority
                  sizes="(max-width: 640px) 100vw, 50vw"
                  placeholder={currentImage?.blurDataUrl ? 'blur' : 'empty'}
                  blurDataURL={currentImage?.blurDataUrl}
                />

                <button
                  ref={zoomTriggerRef}
                  type="button"
                  onKeyDown={handleGalleryKeyDown}
                  onClick={() => {
                    setIsZoomMagnified(false);
                    setIsZoomModalOpen(true);
                  }}
                  aria-label={`Zoom image for ${product.name}`}
                  className="absolute right-3 top-3 inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white/95 text-neutral-900 shadow-sm hover:bg-white transition-colors"
                >
                  <ZoomIn size={18} aria-hidden="true" />
                </button>

                {totalImages > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={goToPreviousImage}
                      onKeyDown={handleGalleryKeyDown}
                      aria-label="Previous product image"
                      className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white/95 text-neutral-900 shadow-sm hover:bg-white transition-colors"
                    >
                      <ChevronLeft size={20} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={goToNextImage}
                      onKeyDown={handleGalleryKeyDown}
                      aria-label="Next product image"
                      className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white/95 text-neutral-900 shadow-sm hover:bg-white transition-colors"
                    >
                      <ChevronRight size={20} aria-hidden="true" />
                    </button>
                    <span className="absolute bottom-3 right-3 rounded-full bg-soft-blue/95 border border-deeper-blue px-2.5 py-1 text-xs font-medium text-deep-ocean">
                      {selectedImage + 1} / {totalImages}
                    </span>
                  </>
                )}
              </div>

              {totalImages > 1 && (
                <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-4 gap-2 sm:gap-3">
                  {images.map((image, index) => (
                    <button
                      key={image.id}
                      type="button"
                      onClick={() => setSelectedImage(index)}
                      onKeyDown={handleGalleryKeyDown}
                      aria-pressed={selectedImage === index}
                      className={`relative aspect-square bg-neutral-100 rounded-md sm:rounded-lg overflow-hidden border-2 transition-all active:scale-95 motion-reduce:transition-none ${
                        selectedImage === index
                          ? 'border-neutral-900'
                          : 'border-transparent hover:border-neutral-300'
                      }`}
                      aria-label={`View image ${index + 1}`}
                    >
                      <Image
                        src={safeImageUrl(image.url)}
                        alt={image.alt?.trim() || `${product.name}${selectedSize ? ` - ${selectedSize}` : ''}`}
                        fill
                        className="object-cover"
                        sizes="80px"
                        placeholder={image.blurDataUrl ? 'blur' : 'empty'}
                        blurDataURL={image.blurDataUrl}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Product Details column */}
            <div className="order-2 md:order-2">
              <div className="flex items-start justify-between gap-3 mb-4 sm:mb-6">
                <div>
                  <p className="text-sm sm:text-base md:text-lg text-neutral-600 mb-1 sm:mb-2">
                    {product.brand}
                  </p>
                  <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 leading-tight">
                    {product.name}
                  </h1>
                </div>
                <button
                  type="button"
                  onClick={handleShare}
                  aria-label={`Share ${product.name}`}
                  className="inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-lg border border-neutral-300 bg-white text-neutral-800 hover:bg-neutral-50 transition-colors flex-shrink-0"
                >
                  <Share2 size={18} aria-hidden="true" />
                </button>
              </div>

              <ProductPrice
                basePrice={activePrice}
                comparePrice={activeComparePrice}
                showSavingsBadge
                className="flex flex-wrap items-baseline gap-2.5 mb-3 sm:mb-4"
                originalPriceClassName="text-base sm:text-lg text-neutral-600 line-through font-normal"
                discountedPriceClassName="text-xl sm:text-2xl font-bold text-neutral-900"
              />

              {/* Authentic real-time variant stock readout */}
              {selectedVariant && (
                <div className="mb-4" role="status" aria-live="polite">
                  {isOutOfStock ? (
                    <div className="space-y-1.5">
                      <span className="inline-block px-3 py-1 text-xs font-semibold rounded-full bg-yellow-100 text-yellow-800 border border-yellow-200">
                        Sold out
                      </span>
                      <p className="flex items-center gap-1.5 text-red-600 font-bold text-sm sm:text-base">
                        <X size={18} strokeWidth={3} aria-hidden="true" />
                        Out of Stock
                      </p>
                    </div>
                  ) : remainingStock !== null && remainingStock <= 5 ? (
                    <span className="inline-flex items-center rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 border border-amber-200">
                      Only {remainingStock} left
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800">
                      In stock
                    </span>
                  )}
                </div>
              )}

              <div className="space-y-4 mt-4">
                {availableSizes.length > 0 && (
                  <div>
                    <div id="size-selector-label" className="text-sm font-medium text-neutral-700 mb-2">
                      Size
                    </div>
                    <div
                      role="radiogroup"
                      aria-labelledby="size-selector-label"
                      className="flex gap-2 flex-wrap"
                    >
                      {availableSizes.map((size, index) => {
                        const isSelected = selectedSize === size;
                        return (
                          <button
                            key={size}
                            ref={(el) => {
                              sizeButtonRefs.current[index] = el;
                            }}
                            type="button"
                            role="radio"
                            aria-checked={isSelected}
                            tabIndex={isSelected || (!selectedSize && index === 0) ? 0 : -1}
                            onClick={() => setSelectedSize(size)}
                            onKeyDown={(e) => handleSizeKeyDown(e, index)}
                            className={`min-h-[44px] min-w-[44px] px-4 py-2 border rounded-lg text-sm font-medium transition-colors ${
                              isSelected
                                ? 'bg-primary-blue border-deeper-blue text-deep-ocean'
                                : 'border-crystal-silver bg-white text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/35'
                            }`}
                          >
                            {size}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div ref={primaryCtaRef} className="flex items-center gap-3">
                  <Button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={isOutOfStock}
                    icon={<ShoppingCart size={20} aria-hidden="true" />}
                    className={`flex-1 ${isOutOfStock ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    {isOutOfStock ? 'Out of stock' : 'Add to cart'}
                  </Button>
                  <Button
                    type="button"
                    onClick={handleToggleWishlist}
                    variant="outline"
                    aria-pressed={inWishlist}
                    aria-label={
                      inWishlist
                        ? `Remove ${product.name} from wishlist`
                        : `Add ${product.name} to wishlist`
                    }
                    className="min-w-[44px] min-h-[44px] px-3"
                    icon={
                      <Heart
                        size={18}
                        aria-hidden="true"
                        className={inWishlist ? 'fill-red-600 text-red-600' : ''}
                      />
                    }
                  />
                </div>

                {/* Delivery estimate by city across Pakistan */}
                <div className="rounded-xl border border-neutral-200 bg-white p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor="delivery-city-select"
                      className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-neutral-900"
                    >
                      <Truck size={16} className="text-neutral-700" aria-hidden="true" />
                      <span>Delivery Estimate (Pakistan)</span>
                    </label>
                    <select
                      id="delivery-city-select"
                      value={selectedCity}
                      onChange={(e) => setSelectedCity(e.target.value)}
                      className="min-h-[38px] rounded-lg border border-neutral-300 bg-ivory px-2.5 py-1 text-xs sm:text-sm text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
                    >
                      {DELIVERY_ESTIMATES_PK.map((entry) => (
                        <option key={entry.city} value={entry.city}>
                          {entry.city}
                        </option>
                      ))}
                    </select>
                  </div>
                  <p className="text-xs sm:text-sm text-neutral-700">
                    Estimated courier delivery to{' '}
                    <span className="font-semibold text-neutral-900">{selectedCityEstimate.city}</span>:{' '}
                    <span className="font-semibold text-neutral-900">{selectedCityEstimate.window}</span>.{' '}
                    {qualifiesFreeShipping
                      ? 'Qualifies for free shipping.'
                      : `Standard shipping ${formatPrice(STANDARD_SHIPPING_COST)} (free over ${formatPrice(FREE_SHIPPING_THRESHOLD)}).`}
                  </p>
                </div>
              </div>

              <div className="mt-6">
                <Card className="border-neutral-200">
                  <CardContent className="p-4 sm:p-6">
                    <h2 className="font-bold text-neutral-900 mb-3 sm:mb-4 text-sm sm:text-base">
                      Product Details
                    </h2>
                    <div className="space-y-2 sm:space-y-3 text-xs sm:text-sm">
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-neutral-600">Brand:</span>
                        <span className="font-medium text-neutral-900 text-right">{product.brand}</span>
                      </div>
                      <div className="flex justify-between items-start gap-2">
                        <span className="text-neutral-600">Category:</span>
                        <span className="font-medium text-neutral-900 text-right">{product.category}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>

              <section className="mt-4 space-y-2" aria-label="Product information">
                <details open className="rounded-xl border border-neutral-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-neutral-900">Description</summary>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-neutral-600">
                    {ownerVerifiedText(product.short_desc || product.description, 'product description')}
                  </p>
                </details>
                <details className="rounded-xl border border-neutral-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-neutral-900">Benefits</summary>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-neutral-600">
                    {ownerVerifiedList(product.benefits, 'product benefits').map((benefit, index) => (
                      <li key={`${benefit}-${index}`}>{benefit}</li>
                    ))}
                  </ul>
                </details>
                <details className="rounded-xl border border-neutral-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-neutral-900">Ingredients</summary>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-neutral-600">
                    {ownerVerifiedText(product.ingredients, 'full ingredient list')}
                  </p>
                </details>
                <details className="rounded-xl border border-neutral-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-neutral-900">How to Use</summary>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-neutral-600">
                    {ownerVerifiedText(product.how_to_use, 'directions for use')}
                  </p>
                </details>
                <details className="rounded-xl border border-neutral-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-neutral-900">Skin Types</summary>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-neutral-600">
                    {ownerVerifiedList(product.skin_types, 'suitable skin types').map((skinType, index) => (
                      <li key={`${skinType}-${index}`}>{skinType}</li>
                    ))}
                  </ul>
                </details>
                <details className="rounded-xl border border-neutral-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-neutral-900">
                    Volume, pH &amp; Shelf Life
                  </summary>
                  <dl className="mt-3 space-y-2 text-sm text-neutral-600">
                    <div>
                      <dt className="font-medium text-neutral-800">Volume</dt>
                      <dd>{ownerVerifiedText(product.volume, 'net volume and units')}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-neutral-800">pH</dt>
                      <dd>{ownerVerifiedText(product.ph, 'measured pH or not applicable')}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-neutral-800">Shelf life</dt>
                      <dd>{ownerVerifiedText(product.shelf_life, 'shelf life and period after opening')}</dd>
                    </div>
                  </dl>
                </details>
                <details className="rounded-xl border border-neutral-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-neutral-900">Certifications</summary>
                  <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-neutral-600">
                    {ownerVerifiedList(product.certifications, 'certifications and supporting evidence').map(
                      (certification, index) => (
                        <li key={`${certification}-${index}`}>{certification}</li>
                      ),
                    )}
                  </ul>
                </details>
                <details className="rounded-xl border border-neutral-200 bg-white p-4">
                  <summary className="cursor-pointer font-semibold text-neutral-900">
                    Warnings &amp; Precautions
                  </summary>
                  <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-neutral-600">
                    {ownerVerifiedText(product.warnings, 'warnings, precautions, and allergy information')}
                  </p>
                </details>
              </section>
            </div>
          </div>

          {reviewsSlot !== undefined ? (
            reviewsSlot
          ) : (
            <section className="mt-10 sm:mt-14 border-t border-neutral-200 pt-8" aria-label="Customer reviews">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
                <h2 className="text-xl sm:text-2xl font-bold text-neutral-900">Customer Reviews</h2>
                {reviews.length > 0 && averageRating !== null ? (
                  <p className="text-sm text-neutral-700">
                    Rated <span className="font-semibold text-neutral-900">{averageRating}</span> out of 5 from{' '}
                    {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'}
                  </p>
                ) : null}
              </div>

              {reviews.length === 0 ? (
                <p className="text-sm text-neutral-600">No customer reviews yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {reviews.map((review) => (
                    <article key={review.id} className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div
                          className="flex items-center gap-1"
                          role="img"
                          aria-label={`Rated ${review.rating} out of 5 stars`}
                        >
                          {[...Array(review.rating)].map((_, idx) => (
                            <span key={idx} className="text-amber-600" aria-hidden="true">
                              &#9733;
                            </span>
                          ))}
                        </div>
                        {review.created_at ? (
                          <time dateTime={review.created_at} className="text-xs text-neutral-600">
                            {new Date(review.created_at).toLocaleDateString('en-US', {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </time>
                        ) : null}
                      </div>
                      {review.title ? (
                        <h3 className="font-semibold text-sm text-neutral-900 mb-1">{review.title}</h3>
                      ) : null}
                      {review.body ? (
                        <p className="text-sm text-neutral-700 leading-relaxed mb-3">{review.body}</p>
                      ) : null}
                      <div className="flex items-center gap-2 text-xs text-neutral-600">
                        <span className="font-medium text-neutral-900">{review.authorName}</span>
                        {review.is_verified ? <span>• Verified buyer</span> : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}

          {relatedSlot ?? null}
        </div>
      </div>

      {/* Sticky mobile Add-to-Cart bar shown only when scrolled past primary CTA */}
      {showStickyMobileBar && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 md:hidden border-t border-neutral-200 bg-ivory/95 backdrop-blur-sm px-3 py-2.5 shadow-lg"
          aria-label="Quick purchase bar"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-neutral-700">
                {product.name}
                {selectedSize ? ` (${selectedSize})` : ''}
              </p>
              <p className="text-sm font-bold text-neutral-900">{formatPrice(activePrice)}</p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={handleAddToCart}
              disabled={isOutOfStock}
              icon={<ShoppingCart size={16} aria-hidden="true" />}
              className={isOutOfStock ? 'opacity-50 cursor-not-allowed' : ''}
            >
              {isOutOfStock ? 'Out of stock' : 'Add to cart'}
            </Button>
          </div>
        </div>
      )}

      {/* Zoom lightbox modal */}
      {isZoomModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Enlarged gallery view for ${product.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <div className="relative w-full max-w-3xl rounded-2xl bg-neutral-950 p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2 pb-3 text-white">
              <span className="text-sm font-medium truncate">{currentImageAlt}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsZoomMagnified((prev) => !prev)}
                  aria-label={isZoomMagnified ? 'Zoom out image' : 'Zoom in image'}
                  aria-pressed={isZoomMagnified}
                  className="inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white"
                >
                  {isZoomMagnified ? <ZoomOut size={18} aria-hidden="true" /> : <ZoomIn size={18} aria-hidden="true" />}
                </button>
                <button
                  ref={zoomCloseRef}
                  type="button"
                  onClick={() => {
                    setIsZoomModalOpen(false);
                    setIsZoomMagnified(false);
                    requestAnimationFrame(() => zoomTriggerRef.current?.focus());
                  }}
                  aria-label="Close image zoom"
                  className="inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="relative aspect-square max-h-[75vh] w-full overflow-hidden rounded-xl bg-soft-blue border border-deeper-blue">
              <Image
                src={currentImageUrl}
                alt={currentImageAlt}
                fill
                className={`object-contain transition-transform duration-200 ${
                  isZoomMagnified ? 'scale-150' : 'scale-100'
                }`}
                sizes="90vw"
              />
              {totalImages > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goToPreviousImage}
                    aria-label="Previous zoomed image"
                    className="absolute left-3 top-1/2 -translate-y-1/2 inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white/90 text-neutral-900"
                  >
                    <ChevronLeft size={20} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={goToNextImage}
                    aria-label="Next zoomed image"
                    className="absolute right-3 top-1/2 -translate-y-1/2 inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full bg-white/90 text-neutral-900"
                  >
                    <ChevronRight size={20} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
