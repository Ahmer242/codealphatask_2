'use client';

import { useState, useMemo, useCallback, useSyncExternalStore } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Heart,
  ShoppingCart,
  Share2,
  Trash2,
  Eye,
  ArrowRight,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/Card';
import toast from 'react-hot-toast';
import { useCartStore } from '@/store/cartStore';
import { removeFromWishlist } from '@/lib/wishlistUtils';
import { formatPrice, getProductSlug } from '@/lib/utils';
import { z } from '@/lib/zod-csp';
import { type Product as CartProduct, type ProductVariant } from '@/store/cartStore';

const productVariantSchema = z.object({
  id: z.string().min(1),
  product_id: z.string().min(1),
  sku: z.string(),
  size: z.string(),
  color: z.string().optional(),
  price: z.number(),
  inventory_count: z.number(),
  is_available: z.boolean(),
});

const productVariantsResponseSchema = z.object({
  success: z.boolean(),
  data: z.object({ variants: z.array(productVariantSchema).optional() }).optional(),
});

type SortOption = 'newest' | 'price-low' | 'price-high';

interface ProductImage {
  id: string;
  url: string;
  alt: string;
  width?: number;
  height?: number;
  blurDataUrl?: string;
  position: number;
  isPrimary?: boolean;
}

interface Product extends CartProduct {
  images?: ProductImage[];
}

interface WishlistProduct extends Product {
  added_at: string;
  variants?: ProductVariant[];
}

const emptySubscribe = () => () => {};

export default function WishlistClient() {
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [selectedItems, setSelectedItems] = useState<Set<string>>(new Set());
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const { addItem } = useCartStore();
  const storeWishlist = useCartStore((s) => s.wishlist);

  const wishlist = useMemo<WishlistProduct[]>(() => {
    if (!isClient) return [];
    let items: WishlistProduct[] = [];
    if (storeWishlist && storeWishlist.length > 0) {
      items = storeWishlist.map((w) => ({
        ...(w.product || {}),
        added_at: w.addedAt || '1970-01-01T00:00:00.000Z',
      }));
    } else {
      try {
        items = JSON.parse(
          localStorage.getItem('user_wishlist') || '[]',
        ) as WishlistProduct[];
      } catch {
        items = [];
      }
    }
    return items.filter((item) => !removedIds.has(item.id));
  }, [isClient, storeWishlist, removedIds]);

  const categories = useMemo(
    () => Array.from(new Set(wishlist.map((item) => item.category))).sort(),
    [wishlist]
  );

  const filteredWishlist = useMemo(() => {
    const filtered = wishlist.filter((item) => {
      if (filterCategory === 'all') return true;
      return item.category === filterCategory;
    });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'price-low':
          return a.base_price - b.base_price;
        case 'price-high':
          return b.base_price - a.base_price;
        case 'newest':
        default:
          return (
            new Date(b.added_at).getTime() - new Date(a.added_at).getTime()
          );
      }
    });

    return filtered;
  }, [wishlist, filterCategory, sortBy]);

  const totalPrice = useMemo(() => {
    return Array.from(selectedItems).reduce((sum, id) => {
      const product = wishlist.find((item) => item.id === id);
      return sum + (product?.base_price || 0);
    }, 0);
  }, [selectedItems, wishlist]);

  const handleRemoveFromWishlist = useCallback((productId: string) => {
    try {
      setRemovedIds((prev) => new Set(prev).add(productId));
      setSelectedItems((prev) => {
        const newSet = new Set(prev);
        newSet.delete(productId);
        return newSet;
      });
      removeFromWishlist(productId);
      toast.success('Removed from wishlist');
    } catch (error) {
      console.error('Failed to remove from wishlist:', error);
      toast.error('Failed to remove from wishlist');
    }
  }, []);

  const getCurrentCartVariant = useCallback(async (product: WishlistProduct) => {
    const storedVariant = product.variants?.[0];
    if (storedVariant) return storedVariant;

    const response = await fetch(`/api/products/${encodeURIComponent(product.id)}`);
    const json: unknown = await response.json();
    const parsed = productVariantsResponseSchema.safeParse(json);
    if (!response.ok || !parsed.success || !parsed.data.success) {
      console.error('[WishlistClient] Unable to load product variants.');
      return null;
    }
    return parsed.data.data?.variants?.[0] ?? null;
  }, []);

  const handleAddToCart = useCallback(
    async (product: WishlistProduct) => {
      try {
        const variant = await getCurrentCartVariant(product);
        const added = variant ? addItem(product, variant) : false;
        if (added) {
          toast.success(`${product.name} added to cart!`);
        } else {
          toast.error(`${product.name} is out of stock`);
        }
      } catch (error) {
        console.error('Failed to add to cart:', error);
        toast.error('Failed to add to cart');
      }
    },
    [addItem, getCurrentCartVariant]
  );

  const toggleSelectItem = useCallback((id: string) => {
    setSelectedItems((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        newSet.add(id);
      }
      return newSet;
    });
  }, []);

  const toggleAllSelect = useCallback(() => {
    if (selectedItems.size === filteredWishlist.length) {
      setSelectedItems(new Set());
    } else {
      setSelectedItems(new Set(filteredWishlist.map((item) => item.id)));
    }
  }, [selectedItems.size, filteredWishlist]);

  const handleAddAllToCart = useCallback(() => {
    if (selectedItems.size === 0) {
      toast.error('Please select items to add to cart');
      return;
    }

    const selected = wishlist.filter((item) => selectedItems.has(item.id));
    let successCount = 0;

    const addSelectedItems = async () => {
      const results = await Promise.all(selected.map(async (product) => {
      try {
          const variant = await getCurrentCartVariant(product);
          return variant ? addItem(product, variant) : false;
      } catch (error) {
        console.error(`Failed to add ${product.name}:`, error);
          return false;
      }
      }));

      successCount = results.filter(Boolean).length;

      if (successCount === selected.length) {
        toast.success(`${successCount} items added to cart!`);
        setSelectedItems(new Set());
      } else if (successCount > 0) {
        toast.success(`${successCount}/${selected.length} items added to cart`);
        setSelectedItems(new Set());
      } else {
        toast.error('No selected items are in stock');
      }
    };

    void addSelectedItems();
  }, [selectedItems, wishlist, addItem, getCurrentCartVariant]);

  const handleShareWishlist = useCallback(() => {
    try {
      const wishlistUrl = `${typeof window !== 'undefined' ? window.location.origin : ''}/wishlist/share/${Math.random()
        .toString(36)
        .substr(2, 9)}`;
      navigator.clipboard.writeText(wishlistUrl);
      toast.success('Wishlist link copied to clipboard!');
    } catch (error) {
      console.error('Failed to copy link:', error);
      toast.error('Failed to copy link');
    }
  }, []);

  const formatDate = useCallback((dateString: string) => {
    try {
      const date = new Date(dateString);
      const today = new Date();
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);

      if (date.toDateString() === today.toDateString()) {
        return 'Today';
      } else if (date.toDateString() === yesterday.toDateString()) {
        return 'Yesterday';
      } else {
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      }
    } catch {
      return 'Unknown';
    }
  }, []);

  if (!isClient) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-neutral-50 to-neutral-100" />
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-neutral-50 to-neutral-100 pb-32 sm:pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <Heart className="w-8 h-8 text-neutral-900 fill-neutral-900" />
              <h1 className="text-3xl sm:text-4xl font-bold text-neutral-900">
                My Wishlist
              </h1>
            </div>
            <p className="text-neutral-600 text-sm sm:text-base">
              Save your favorite items and track their availability
            </p>
          </div>
          {wishlist.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleShareWishlist}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-neutral-200 hover:bg-neutral-50 text-neutral-900 rounded-lg text-sm font-medium transition-colors shadow-sm"
              >
                <Share2 size={16} />
                Share Wishlist
              </button>
            </div>
          )}
        </div>

        {wishlist.length === 0 ? (
          <Card className="p-8 sm:p-12 text-center max-w-xl mx-auto">
            <Heart className="w-16 h-16 text-neutral-300 mx-auto mb-4" />
            <h2 className="text-xl sm:text-2xl font-bold text-neutral-900 mb-2">
              Your wishlist is empty
            </h2>
            <p className="text-neutral-600 mb-6 text-sm sm:text-base">
              Explore our collection and save your favorite beauty products for later.
            </p>
            <Link
              href="/products"
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-primary-blue border border-deeper-blue px-6 py-2.5 text-base font-medium text-deep-ocean hover:bg-deeper-blue transition-colors"
            >
              <ArrowRight size={18} aria-hidden="true" />
              Explore Products
            </Link>
          </Card>
        ) : (
          <div className="space-y-6">
            {/* Filters & Sorting */}
            <div className="bg-white p-4 rounded-xl border border-neutral-200 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-4 w-full sm:w-auto">
                <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-neutral-700">
                  <input
                    type="checkbox"
                    checked={
                      selectedItems.size === filteredWishlist.length &&
                      filteredWishlist.length > 0
                    }
                    onChange={toggleAllSelect}
                    className="w-4 h-4 rounded text-neutral-900 focus:ring-neutral-900 border-neutral-300"
                  />
                  Select All ({filteredWishlist.length})
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                {categories.length > 0 && (
                  <select
                    aria-label="Filter wishlist by category"
                    value={filterCategory}
                    onChange={(e) => setFilterCategory(e.target.value)}
                    className="min-h-[44px] px-3 py-1.5 bg-neutral-50 border border-neutral-200 rounded-lg text-sm font-medium text-neutral-700 focus:outline-none focus:ring-2 focus:ring-deep-ocean"
                  >
                    <option value="all">All Categories</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                )}

                <select
                  aria-label="Sort wishlist"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="min-h-[44px] px-3 py-1.5 bg-neutral-50 border border-neutral-200 rounded-lg text-sm font-medium text-neutral-700 focus:outline-none focus:ring-2 focus:ring-deep-ocean"
                >
                  <option value="newest">Recently Added</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                </select>
              </div>
            </div>

            {/* Grid */}
            {filteredWishlist.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredWishlist.map((product) => {
                  const isSelected = selectedItems.has(product.id);
                  const image = product.images?.[0];
                  const imgUrl = image?.url.startsWith('data:') || image?.url.startsWith('blob:') || image?.url.startsWith('file:')
                    ? '/placeholder.png'
                    : image?.url || '/placeholder.png';

                  return (
                    <Card
                      key={product.id}
                      className={`relative overflow-hidden transition-all duration-200 hover:shadow-md ${isSelected ? 'ring-2 ring-neutral-900 bg-neutral-50/50' : ''
                        }`}
                    >
                      <CardContent className="p-4">
                        <div className="relative aspect-square w-full mb-4 rounded-lg overflow-hidden bg-neutral-100">
                          <input
                            type="checkbox"
                            aria-label={`Select ${product.name}`}
                            checked={isSelected}
                            onChange={() => toggleSelectItem(product.id)}
                            className="absolute top-3 left-3 z-10 w-5 h-5 rounded text-neutral-900 focus:ring-neutral-900 border-neutral-300 shadow-sm"
                          />
                          <Image
                            src={imgUrl}
                            alt={image?.alt?.trim() || product.name}
                            fill
                            className="object-cover"
                            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                            placeholder={image?.blurDataUrl ? 'blur' : 'empty'}
                            blurDataURL={image?.blurDataUrl}
                          />
                        </div>

                        <div className="flex flex-col gap-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">
                                {product.brand}
                              </p>
                              <h2 className="font-semibold text-neutral-900 line-clamp-1">
                                {product.name}
                              </h2>
                            </div>
                            <span className="font-bold text-neutral-900 text-lg">
                              {formatPrice(product.base_price)}
                            </span>
                          </div>

                          <div className="flex items-center justify-end text-sm">
                            <div className="text-xs text-neutral-600">
                              Added {formatDate(product.added_at)}
                            </div>
                          </div>

                          <div className="space-y-2 mt-4">
                            <Link
                              href={`/products/${getProductSlug(product)}`}
                              className="w-full min-h-[44px] px-4 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-900 rounded-lg font-medium text-sm transition-colors flex items-center justify-center gap-2"
                            >
                              <Eye size={16} aria-hidden="true" />
                              View Details
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleAddToCart(product)}
                              className="w-full min-h-[44px] px-4 py-2 bg-primary-blue hover:bg-deeper-blue border border-deeper-blue text-deep-ocean rounded-lg font-medium text-sm transition-colors flex items-center justify-center gap-2"
                              aria-label={`Add ${product.name} to cart`}
                            >
                              <ShoppingCart size={16} aria-hidden="true" />
                              Add to Cart
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveFromWishlist(product.id)}
                              className="w-full min-h-[44px] px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg font-medium text-sm transition-colors flex items-center justify-center gap-2 border border-red-200"
                              aria-label={`Remove ${product.name} from wishlist`}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                              Remove
                            </button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card className="p-8 text-center">
                <p className="text-neutral-600 mb-4">
                  No items match your active filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFilterCategory('all');
                    setSortBy('newest');
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center rounded-lg bg-primary-blue border border-deeper-blue px-5 py-2.5 text-sm font-semibold text-deep-ocean hover:bg-deeper-blue transition-colors"
                >
                  Clear filters
                </button>
              </Card>
            )}

            {/* Summary Bar */}
            {selectedItems.size > 0 && (
              <div className="fixed bottom-0 left-0 right-0 bg-white border-t border-neutral-200 shadow-lg z-40">
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div>
                    <p className="text-sm text-neutral-600">
                      {selectedItems.size} item
                      {selectedItems.size !== 1 ? 's' : ''} selected
                    </p>
                    <p className="text-2xl font-bold text-neutral-900">
                      {formatPrice(totalPrice)}
                    </p>
                  </div>
                  <div className="flex gap-3 w-full sm:w-auto">
                    <button
                      onClick={() => setSelectedItems(new Set())}
                      className="flex-1 sm:flex-none px-4 py-2 text-neutral-700 hover:bg-neutral-100 rounded-lg font-medium transition-colors"
                    >
                      Clear
                    </button>
                    <button
                      onClick={handleAddAllToCart}
                      className="flex-1 sm:flex-none px-6 py-2 bg-primary-blue hover:bg-deeper-blue border border-deeper-blue text-deep-ocean rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                    >
                      <ShoppingCart size={18} />
                      Add to Cart
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
