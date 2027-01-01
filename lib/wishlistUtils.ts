// lib/wishlistUtils.ts

import toast from 'react-hot-toast';
import { useCartStore, type Product, type ProductVariant } from '@/store/cartStore';
import { announcePolite } from '@/lib/a11y/announcer';

export interface WishlistProduct {
  id: string;
  name: string;
  slug: string;
  brand: string;
  base_price: number;
  category: string;
  images: Array<{ url: string; alt?: string | null }>;
  created_at: string;
  is_active: boolean;
  added_at?: string;
}

type WishlistInput = Pick<Product, 'id' | 'name'> & Partial<Product>;

/**
 * Add product to wishlist
 */
export const addToWishlist = (product: WishlistInput): boolean => {
  try {
    const wishlist = JSON.parse(localStorage.getItem('user_wishlist') || '[]') as Array<{
      id?: string;
    }>;

    // Check if product already exists
    const exists = wishlist.some((item) => item.id === product.id);

    if (exists) {
      toast.error('Already in wishlist');
      return false;
    }

    // Add to wishlist with timestamp
    const wishlistItem = {
      ...product,
      added_at: new Date().toISOString(),
    };

    wishlist.push(wishlistItem);
    localStorage.setItem('user_wishlist', JSON.stringify(wishlist));
    // Sync with Zustand store so header and other components update
    try {
      const store = useCartStore.getState();
      const storeWishlist = store.wishlist || [];
      const alreadyInStore = storeWishlist.some((w) => w.product?.id === product.id);
      if (!alreadyInStore) {
        const fallbackProduct: Product = {
          id: product.id,
          name: product.name,
          slug: product.slug ?? product.id,
          brand: product.brand ?? 'MIVESSORA',
          category: product.category ?? '',
          description: product.description ?? '',
          base_price: product.base_price ?? 0,
          is_active: product.is_active ?? true,
          images: product.images ?? [],
        };
        const fallbackVariant: ProductVariant = {
          id: `${product.id}-default`,
          product_id: product.id,
          sku: `${product.id}-DEFAULT`,
          size: 'Standard',
          price: fallbackProduct.base_price,
          inventory_count: 0,
          is_available: false,
        };
        const newStoreItem = {
          id: `${product.id}`,
          product: fallbackProduct,
          variant: fallbackVariant,
          addedAt: wishlistItem.added_at,
        };
        useCartStore.setState({ wishlist: [...storeWishlist, newStoreItem] });
      }
    } catch (e) {
      // non-fatal
      console.warn('Failed to sync wishlist to store', e);
    }
    toast.success('Added to wishlist!');
    announcePolite(`Added ${product?.name || 'item'} to wishlist.`);
    return true;
  } catch (error) {
    console.error('Error adding to wishlist:', error);
    toast.error('Failed to add to wishlist');
    return false;
  }
};

/**
 * Remove product from wishlist
 */
export const removeFromWishlist = (productId: string): boolean => {
  try {
    const wishlist = JSON.parse(localStorage.getItem('user_wishlist') || '[]') as Array<{
      id?: string;
    }>;
    const updated = wishlist.filter((item) => item.id !== productId);
    localStorage.setItem('user_wishlist', JSON.stringify(updated));
    // Also sync removal to Zustand store
    try {
      const store = useCartStore.getState();
      const storeWishlist = store.wishlist || [];
      const newStoreWishlist = storeWishlist.filter((w) => w.product?.id !== productId);
      useCartStore.setState({ wishlist: newStoreWishlist });
    } catch (e) {
      console.warn('Failed to sync wishlist removal to store', e);
    }
    toast.success('Removed from wishlist');
    announcePolite('Removed item from wishlist.');
    return true;
  } catch (error) {
    console.error('Error removing from wishlist:', error);
    toast.error('Failed to remove from wishlist');
    return false;
  }
};

/**
 * Check if product is in wishlist
 */
export const isInWishlist = (productId: string): boolean => {
  try {
    const wishlist = JSON.parse(localStorage.getItem('user_wishlist') || '[]') as Array<{
      id?: string;
    }>;
    return wishlist.some((item) => item.id === productId);
  } catch (error) {
    console.error('Error checking wishlist:', error);
    return false;
  }
};

/**
 * Get wishlist count
 */
export const getWishlistCount = (): number => {
  try {
    const wishlist = JSON.parse(localStorage.getItem('user_wishlist') || '[]') as unknown[];
    return wishlist.length;
  } catch (error) {
    console.error('Error getting wishlist count:', error);
    return 0;
  }
};

/**
 * Toggle product in/out of wishlist
 */
export const toggleWishlist = (product: WishlistInput): boolean => {
  const isInList = isInWishlist(product.id);
  if (isInList) {
    return removeFromWishlist(product.id);
  } else {
    return addToWishlist(product);
  }
};

/**
 * Get all wishlist products
 */
export const getWishlist = (): WishlistProduct[] => {
  try {
    return JSON.parse(localStorage.getItem('user_wishlist') || '[]');
  } catch (error) {
    console.error('Error getting wishlist:', error);
    return [];
  }
};

/**
 * Clear entire wishlist
 */
export const clearWishlist = (): boolean => {
  try {
    localStorage.setItem('user_wishlist', JSON.stringify([]));
    toast.success('Wishlist cleared');
    return true;
  } catch (error) {
    console.error('Error clearing wishlist:', error);
    toast.error('Failed to clear wishlist');
    return false;
  }
};