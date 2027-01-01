'use client';

import { useEffect, useState, useTransition } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Edit, Eye, Package, Plus, Search, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import {
  adjustVariantInventoryAction,
  deleteProductAction,
  toggleProductActiveAction,
} from '@/app/admin/actions';
import AdminShell from '@/components/admin/AdminShell';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { formatPrice, getProductSlug } from '@/lib/utils';

interface ProductImage {
  id: string;
  product_id: string;
  url: string;
  alt: string;
  position: number;
  blurDataUrl?: string;
}

interface ProductVariant {
  id: string;
  sku: string;
  size: string | null;
  price: number;
  inventory_count: number;
  is_available: boolean;
}

interface Product {
  id: string;
  name: string;
  slug: string;
  brand: string;
  base_price: number;
  compare_price?: number | null;
  is_active: boolean;
  category: string;
  images: ProductImage[];
  variants?: ProductVariant[];
}

export default function AdminProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    async function loadProducts() {
      setIsLoading(true);
      try {
        const res = await fetch('/api/products?admin=true');
        const json = (await res.json()) as {
          success?: boolean;
          data?: Product[];
          error?: string;
        };

        if (res.ok && json.success && Array.isArray(json.data)) {
          setProducts(json.data);
          const initialDrafts: Record<string, string> = {};
          for (const product of json.data) {
            for (const variant of product.variants ?? []) {
              initialDrafts[variant.id] = String(variant.inventory_count ?? 0);
            }
          }
          setStockDrafts(initialDrafts);
        } else {
          toast.error(json.error || 'Failed to load products');
          setProducts([]);
        }
      } catch {
        toast.error('Network error loading products');
        setProducts([]);
      } finally {
        setIsLoading(false);
      }
    }
    void loadProducts();
  }, []);

  const handleToggleActive = (product: Product) => {
    const nextActive = !product.is_active;
    startTransition(async () => {
      const result = await toggleProductActiveAction({
        productId: product.id,
        isActive: nextActive,
      });

      if (!result.success) {
        toast.error(result.error || 'Could not update publish status.');
        return;
      }

      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, is_active: nextActive } : p)),
      );
      toast.success(nextActive ? `"${product.name}" published live` : `"${product.name}" moved to Draft`);
    });
  };

  const handleSaveStock = (productId: string, variantId: string) => {
    const raw = stockDrafts[variantId];
    const nextCount = Number.parseInt(raw ?? '', 10);
    if (!Number.isInteger(nextCount) || nextCount < 0) {
      toast.error('Inventory must be a whole number >= 0.');
      return;
    }

    startTransition(async () => {
      const result = await adjustVariantInventoryAction({
        variantId,
        productId,
        inventoryCount: nextCount,
      });
      if (!result.success) {
        toast.error(result.error || 'Could not update stock.');
        return;
      }

      setProducts((prev) =>
        prev.map((p) =>
          p.id !== productId
            ? p
            : {
                ...p,
                variants: (p.variants ?? []).map((v) =>
                  v.id === variantId ? { ...v, inventory_count: nextCount } : v,
                ),
              },
        ),
      );
      toast.success('Inventory updated');
    });
  };

  const confirmDeleteProduct = async () => {
    if (!productToDelete) return;
    setIsDeleting(true);

    try {
      const result = await deleteProductAction(productToDelete.id);
      if (!result.success) {
        toast.error(result.error || 'Failed to delete product');
      } else {
        setProducts((prev) => prev.filter((p) => p.id !== productToDelete.id));
        toast.success(`"${productToDelete.name}" deleted`);
      }
    } catch (err: unknown) {
      console.error('API delete product error:', err);
      toast.error('Network error deleting product');
    } finally {
      setIsDeleting(false);
      setProductToDelete(null);
    }
  };

  const filteredProducts = products.filter(
    (product) =>
      product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      product.brand.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (product.category || '').toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <AdminShell activeSection="products" badgeLabel="Catalog">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900">Products & Inventory</h1>
            <p className="text-sm text-neutral-600 mt-1">
              Publish or draft items, adjust variant inventory, and upload optimized images.
            </p>
          </div>
          <Link href="/admin/products/add">
            <Button icon={<Plus size={18} aria-hidden="true" />} className="w-full sm:w-auto">
              Add New Product
            </Button>
          </Link>
        </div>

        <Card>
          <CardContent className="p-4">
            <div className="relative">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"
                size={20}
                aria-hidden="true"
              />
              <input
                type="text"
                placeholder="Search by product name, brand, or category..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-900 text-sm"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-0 sm:p-6">
            {isLoading ? (
              <div className="p-8 text-center">
                <div className="w-8 h-8 border-4 border-neutral-900 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm text-neutral-600">Loading catalog from database...</p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="p-8 text-center">
                <Package className="mx-auto h-12 w-12 text-neutral-400 mb-3" aria-hidden="true" />
                <h2 className="text-lg font-bold text-neutral-900 mb-1">No products found</h2>
                <p className="text-sm text-neutral-600 mb-4">
                  {searchQuery
                    ? 'Try adjusting your search criteria'
                    : 'Get started by creating your first product'}
                </p>
                {!searchQuery && (
                  <Link href="/admin/products/add">
                    <Button icon={<Plus size={18} aria-hidden="true" />}>Add Product</Button>
                  </Link>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-neutral-200 text-xs font-semibold text-neutral-500 uppercase tracking-wider bg-neutral-50">
                      <th className="p-4">Product</th>
                      <th className="p-4">Category</th>
                      <th className="p-4">Price</th>
                      <th className="p-4">Variant Stock</th>
                      <th className="p-4">Status</th>
                      <th className="sticky right-0 z-20 bg-neutral-50 p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 text-sm">
                    {filteredProducts.map((product) => {
                      const image = product.images?.[0];
                      const imgUrl = image?.url || '/placeholder.png';

                      return (
                        <tr key={product.id} className="group hover:bg-neutral-50 transition-colors">
                          <td className="p-4">
                            <div className="flex items-center gap-3">
                              <div className="relative w-12 h-12 rounded-lg bg-neutral-100 overflow-hidden flex-shrink-0 border border-neutral-200">
                                <Image
                                  src={imgUrl}
                                  alt={image?.alt?.trim() || product.name}
                                  fill
                                  sizes="48px"
                                  className="object-cover"
                                  placeholder={image?.blurDataUrl ? 'blur' : 'empty'}
                                  blurDataURL={image?.blurDataUrl}
                                />
                              </div>
                              <div className="min-w-0">
                                <h3 className="font-semibold text-neutral-900 truncate max-w-[200px] sm:max-w-xs">
                                  {product.name}
                                </h3>
                                <p className="text-xs text-neutral-500">{product.brand}</p>
                              </div>
                            </div>
                          </td>
                          <td className="p-4 font-medium text-neutral-700">{product.category}</td>
                          <td className="p-4 font-semibold text-neutral-900">
                            {formatPrice(product.base_price)}
                          </td>
                          <td className="p-4">
                            {(product.variants ?? []).length === 0 ? (
                              <span className="text-xs text-neutral-500">No variants</span>
                            ) : (
                              <div className="space-y-1.5">
                                {(product.variants ?? []).map((variant) => (
                                  <div key={variant.id} className="flex items-center gap-1.5">
                                    <span className="text-xs text-neutral-600 min-w-[52px]">
                                      {variant.size || variant.sku}:
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      aria-label={`Stock for ${product.name} ${variant.size || variant.sku}`}
                                      value={stockDrafts[variant.id] ?? String(variant.inventory_count)}
                                      onChange={(e) =>
                                        setStockDrafts((prev) => ({
                                          ...prev,
                                          [variant.id]: e.target.value,
                                        }))
                                      }
                                      className="w-16 rounded border border-neutral-300 px-1.5 py-0.5 text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={isPending}
                                      onClick={() => handleSaveStock(product.id, variant.id)}
                                      className="rounded border border-neutral-300 px-2 py-0.5 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                                    >
                                      Save
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="p-4">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleToggleActive(product)}
                              title={product.is_active ? 'Click to move to Draft' : 'Click to Publish live'}
                            >
                              <Badge variant={product.is_active ? 'success' : 'warning'}>
                                {product.is_active ? 'Active (Live)' : 'Draft'}
                              </Badge>
                            </button>
                          </td>
                          <td className="sticky right-0 z-10 whitespace-nowrap bg-white p-4 text-right group-hover:bg-neutral-50">
                            <div className="flex items-center justify-end gap-2">
                              <Link
                                href={`/admin/products/edit/${product.id}`}
                                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                                aria-label={`Edit ${product.name}`}
                              >
                                <Edit size={16} aria-hidden="true" />
                                Edit
                              </Link>
                              {product.is_active && (
                                <Link
                                  href={`/products/${getProductSlug(product)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="rounded-lg p-1.5 text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
                                  title="View on store"
                                  aria-label={`View ${product.name} on store`}
                                >
                                  <Eye size={18} aria-hidden="true" />
                                </Link>
                              )}
                              <button
                                type="button"
                                onClick={() => setProductToDelete(product)}
                                className="p-1.5 text-red-600 hover:text-red-800 rounded-lg hover:bg-red-50"
                                title="Delete Product"
                                aria-label={`Delete ${product.name}`}
                              >
                                <Trash2 size={18} aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {productToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete product confirmation"
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-neutral-200">
            <h3 className="text-xl font-bold text-neutral-900 mb-2">Delete Product</h3>
            <p className="text-neutral-600 text-sm mb-6">
              Are you sure you want to delete <strong>&quot;{productToDelete.name}&quot;</strong>? This permanently removes the product and its variants.
            </p>
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => setProductToDelete(null)} disabled={isDeleting}>
                Cancel
              </Button>
              <Button variant="danger" onClick={confirmDeleteProduct} isLoading={isDeleting}>
                {isDeleting ? 'Deleting...' : 'Delete Permanently'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
