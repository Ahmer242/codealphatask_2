'use client';

import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Plus, X, Upload } from 'lucide-react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import toast from 'react-hot-toast';
import { categories, sizes } from '@/lib/utils/sample-data';
import ProductContentFields from '@/components/admin/products/ProductContentFields';
import {
  joinContentLines,
  splitContentLines,
  type ProductContentFormData,
} from '@/lib/product-content';

interface ProductImage {
  id?: string;
  url: string;
  alt?: string;
  position?: number;
  width?: number;
  height?: number;
  blurDataUrl?: string;
}

interface ProductVariant {
  id?: string;
  sku?: string;
  size: string;
  color?: string;
  price?: number;
  inventory_count?: number;
}

export default function EditProductPage() {
  const router = useRouter();
  const params = useParams();
  const productId = params?.id as string;

  const [isLoadingProduct, setIsLoadingProduct] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [originalImages, setOriginalImages] = useState<ProductImage[]>([]);
  const [existingImages, setExistingImages] = useState<ProductImage[]>([]);
  const [imageFiles, setImageFiles] = useState<Array<{ file: File; previewUrl: string }>>([]);
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [customSizeInput, setCustomSizeInput] = useState('');

  const toggleSize = (size: string) => {
    setSelectedSizes((prev) =>
      prev.includes(size) ? prev.filter((s) => s !== size) : [...prev, size]
    );
  };

  const handleAddCustomSize = () => {
    const trimmed = customSizeInput.trim();
    if (!trimmed) return;

    const newSizes = trimmed.includes(',')
      ? trimmed.split(',').map((s: string) => s.trim()).filter(Boolean)
      : [trimmed];

    setSelectedSizes((prev) => {
      const updated = [...prev];
      for (const size of newSizes) {
        if (!updated.includes(size)) {
          updated.push(size);
        }
      }
      return updated;
    });

    setCustomSizeInput('');
  };

  const removeSize = (sizeToRemove: string) => {
    setSelectedSizes((prev) => prev.filter((s) => s !== sizeToRemove));
  };

  const [formData, setFormData] = useState<ProductContentFormData & {
    name: string;
    brand: string;
    category: string;
    description: string;
    basePrice: string;
    comparePrice: string;
    sku: string;
    inventory: string;
  }>({
    name: '',
    brand: 'MIVESSORA',
    category: '',
    description: '',
    basePrice: '',
    comparePrice: '',
    sku: '',
    inventory: '',
    shortDesc: '',
    benefitsText: '',
    ingredients: '',
    howToUse: '',
    skinTypesText: '',
    volume: '',
    ph: '',
    shelfLife: '',
    certificationsText: '',
    warnings: '',
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Load existing product details directly from database API route
  useEffect(() => {
    if (!productId) return;

    async function loadProductDetails() {
      setIsLoadingProduct(true);

      try {
        const res = await fetch(`/api/products/${productId}?admin=true`);
        
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          toast.error(json.error || 'Product not found');
          router.push('/admin/products');
          return;
        }

        const json = await res.json();
        if (json.success && json.data) {
          const foundProduct = json.data;

          const imgs: ProductImage[] = Array.isArray(foundProduct.images)
            ? foundProduct.images
            : [];

          const pVariants: ProductVariant[] = foundProduct.variants || [];
          const extractedSizes = Array.from(new Set(pVariants.map((v) => v.size).filter(Boolean)));

          const totalStock = pVariants.reduce((sum, v) => sum + (v.inventory_count || 0), 0);
          const baseSku = pVariants[0]?.sku ? pVariants[0].sku.split('-')[0] : `SKU-${foundProduct.id?.substring(0, 6)}`;

          setFormData({
            name: foundProduct.name || '',
            brand: foundProduct.brand || 'MIVESSORA',
            category: foundProduct.category || '',
            description: foundProduct.description || '',
            shortDesc: foundProduct.short_desc || '',
            benefitsText: joinContentLines(foundProduct.benefits),
            ingredients: foundProduct.ingredients || '',
            howToUse: foundProduct.how_to_use || '',
            skinTypesText: joinContentLines(foundProduct.skin_types),
            volume: foundProduct.volume || '',
            ph: foundProduct.ph || '',
            shelfLife: foundProduct.shelf_life || '',
            certificationsText: joinContentLines(foundProduct.certifications),
            warnings: foundProduct.warnings || '',
            basePrice: foundProduct.base_price?.toString() || foundProduct.basePrice?.toString() || '',
            comparePrice: foundProduct.compare_price?.toString() || foundProduct.comparePrice?.toString() || '',
            sku: foundProduct.sku || baseSku,
            inventory: (foundProduct.inventory || totalStock || 100).toString(),
          });

          setOriginalImages(imgs);
          setExistingImages(imgs);
          setSelectedSizes(extractedSizes.length > 0 ? extractedSizes : ['Standard']);
          setIsActive(Boolean(foundProduct.is_active));
        } else {
          toast.error(json.error || 'Product not found');
          router.push('/admin/products');
        }
      } catch (err: unknown) {
        console.error('Failed to load product from API:', err);
        toast.error('Network error loading product details');
        router.push('/admin/products');
      } finally {
        setIsLoadingProduct(false);
      }
    }

    loadProductDetails();
  }, [productId, router]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const handleContentChange = (field: keyof ProductContentFormData, value: string) => {
    setFormData((previous) => ({ ...previous, [field]: value }));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    const selected = Array.from(files)
      .filter((file) => {
        if (!acceptedTypes.has(file.type) || file.size < 1 || file.size > 5 * 1024 * 1024) {
          toast.error(`${file.name} must be a JPEG, PNG, or WebP file no larger than 5 MB.`);
          return false;
        }
        return true;
      })
      .map((file) => ({ file, previewUrl: URL.createObjectURL(file) }));

    if (selected.length > 0) {
      setImageFiles((previous) => [...previous, ...selected]);
    }

    e.target.value = '';
  };

  const removeExistingImage = (imageId: string | undefined) => {
    if (imageId) {
      setExistingImages((previous) => previous.filter((image) => image.id !== imageId));
    }
  };

  const removeNewImage = (index: number) => {
    const image = imageFiles[index];
    if (image) URL.revokeObjectURL(image.previewUrl);
    setImageFiles((previous) => previous.filter((_, imageIndex) => imageIndex !== index));
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.name.trim()) newErrors.name = 'Product name is required';
    if (!formData.category) newErrors.category = 'Category is required';
    if (!formData.description.trim()) newErrors.description = 'Description is required';
    if (!formData.basePrice || Number(formData.basePrice) < 0)
      newErrors.basePrice = 'Valid non-negative price is required';
    if (
      formData.comparePrice &&
      Number(formData.comparePrice) < Number(formData.basePrice || 0)
    ) {
      newErrors.comparePrice = 'Compare-at price must be greater than or equal to base price';
    }
    if (!formData.sku.trim()) newErrors.sku = 'SKU is required';
    if (!formData.inventory || Number(formData.inventory) < 0)
      newErrors.inventory = 'Valid inventory count is required';
    if (existingImages.length + imageFiles.length === 0) {
      newErrors.images = 'At least one product image is required';
    }
    if (selectedSizes.length === 0) newErrors.sizes = 'Select at least one size';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validate()) {
      toast.error('Please fill in all required fields');
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await fetch(`/api/products/${productId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formData.name.trim(),
          brand: formData.brand.trim(),
          category: formData.category,
          description: formData.description.trim(),
          shortDesc: formData.shortDesc.trim(),
          benefits: splitContentLines(formData.benefitsText),
          ingredients: formData.ingredients.trim(),
          howToUse: formData.howToUse.trim(),
          skinTypes: splitContentLines(formData.skinTypesText),
          volume: formData.volume.trim(),
          ph: formData.ph.trim(),
          shelfLife: formData.shelfLife.trim(),
          certifications: splitContentLines(formData.certificationsText),
          warnings: formData.warnings.trim(),
          basePrice: Number(formData.basePrice),
          comparePrice: formData.comparePrice ? Number(formData.comparePrice) : null,
          sku: formData.sku.trim(),
          inventory: Number(formData.inventory),
          selectedSizes,
          isActive,
        }),
      });

      const json: { success?: boolean; error?: string; message?: string } =
        await res.json().catch(() => ({}));

      if (!res.ok || !json.success) {
        toast.error(json.error || 'Failed to update product');
        setIsSubmitting(false);
        return;
      }

      const retainedImageIds = new Set(existingImages.map((image) => image.id));
      const removedImageIds = originalImages
        .map((image) => image.id)
        .filter((imageId): imageId is string => Boolean(imageId && !retainedImageIds.has(imageId)));

      if (removedImageIds.length > 0) {
        const deleteResponse = await fetch(`/api/products/${productId}/images`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageIds: removedImageIds }),
        });
        const deleteResult: { success?: boolean; error?: string } =
          await deleteResponse.json().catch(() => ({}));
        if (!deleteResponse.ok || !deleteResult.success) {
          toast.error(deleteResult.error || 'Product details saved, but removed images could not be deleted.');
          setIsSubmitting(false);
          return;
        }
        setOriginalImages(existingImages);
      }

      for (let index = 0; index < imageFiles.length; index += 1) {
        const image = imageFiles[index];
        const uploadData = new FormData();
        uploadData.set('file', image.file);
        uploadData.set('alt', `${formData.name.trim()}${selectedSizes[0] ? ` - ${selectedSizes[0]}` : ''}`);
        const uploadResponse = await fetch(`/api/products/${productId}/images/process`, {
          method: 'POST',
          body: uploadData,
        });
        const uploadResult: { success?: boolean; error?: string } =
          await uploadResponse.json().catch(() => ({}));

        if (!uploadResponse.ok || !uploadResult.success) {
          const completedImages = imageFiles.slice(0, index);
          completedImages.forEach((completedImage) => URL.revokeObjectURL(completedImage.previewUrl));
          setImageFiles((previous) => previous.slice(index));
          toast.error(uploadResult.error || 'Product details saved, but an image could not be uploaded.');
          setIsSubmitting(false);
          return;
        }
      }

      imageFiles.forEach((image) => URL.revokeObjectURL(image.previewUrl));
      toast.success(json.message || 'Product updated successfully!');
      router.push('/admin/products');
    } catch (err: unknown) {
      console.error('API update product error:', err);
      toast.error('Network error updating product');
      setIsSubmitting(false);
    }
  };

  if (isLoadingProduct) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-neutral-900 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-neutral-600">Loading product details...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50">
      <header className="bg-ivory border-b border-neutral-200 sticky top-0 z-40">
        <div className="px-6 py-4">
          <div className="flex items-center gap-4">
            <Link href="/admin/products">
              <Button variant="ghost" icon={<ArrowLeft size={18} />}>
                Back
              </Button>
            </Link>
            <h1 className="text-2xl font-bold text-neutral-900">Edit Product</h1>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Basic Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input
                label="Product Name"
                name="name"
                value={formData.name}
                onChange={handleChange}
                error={errors.name}
                required
                placeholder="e.g. Silk Glow Face Cream"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="edit-product-brand" className="block text-sm font-medium text-neutral-700 mb-1">
                    Brand
                  </label>
                  <input
                    id="edit-product-brand"
                    type="text"
                    name="brand"
                    value={formData.brand}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-900 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="edit-product-category" className="block text-sm font-medium text-neutral-700 mb-1">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="edit-product-category"
                    name="category"
                    value={formData.category}
                    onChange={handleChange}
                    className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-900 text-sm ${
                      errors.category ? 'border-red-500' : 'border-neutral-300'
                    }`}
                  >
                    <option value="">Select Category</option>
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {errors.category && (
                    <p className="mt-1 text-xs text-red-500">{errors.category}</p>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="edit-product-description" className="block text-sm font-medium text-neutral-700 mb-1">
                  Description <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="edit-product-description"
                  name="description"
                  rows={4}
                  value={formData.description}
                  onChange={handleChange}
                  placeholder="Describe the product details..."
                  className={`w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-900 text-sm ${
                    errors.description ? 'border-red-500' : 'border-neutral-300'
                  }`}
                />
                {errors.description && (
                  <p className="mt-1 text-xs text-red-500">{errors.description}</p>
                )}
              </div>
            </CardContent>
          </Card>

          <ProductContentFields value={formData} onChange={handleContentChange} />

          <Card>
            <CardHeader>
              <CardTitle>Pricing & Inventory</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Base Price (Rs.)"
                  type="number"
                  name="basePrice"
                  value={formData.basePrice}
                  onChange={handleChange}
                  error={errors.basePrice}
                  required
                  placeholder="2450"
                  step="0.01"
                />

                <Input
                  label="Compare At Price (Rs.) — optional sale price reference"
                  type="number"
                  name="comparePrice"
                  value={formData.comparePrice}
                  onChange={handleChange}
                  placeholder="2990"
                  step="0.01"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Base SKU Prefix"
                  name="sku"
                  value={formData.sku}
                  onChange={handleChange}
                  error={errors.sku}
                  required
                  placeholder="AIS-SGC"
                />

                <Input
                  label="Total Stock Inventory"
                  type="number"
                  name="inventory"
                  value={formData.inventory}
                  onChange={handleChange}
                  error={errors.inventory}
                  required
                  placeholder="100"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Product Images</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-neutral-500">
                Upload JPEG, PNG, or WebP files up to 5 MB. Images are converted and stored securely.
              </p>

              <div className="flex items-center gap-3">
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 bg-neutral-900 text-white rounded-lg text-sm font-medium hover:bg-neutral-800 transition-colors">
                  <Upload size={16} />
                  <span>Upload Image Files</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              {existingImages.length + imageFiles.length > 0 && (
                <div className="flex flex-wrap gap-3 my-3 p-3 bg-neutral-50 rounded-lg border border-neutral-200">
                  {existingImages.map((image, idx) => (
                    <div key={image.id ?? `existing-${idx}`} className="relative w-20 h-20 rounded-lg overflow-hidden border border-neutral-200 group bg-white">
                      <Image
                        src={image.url}
                        alt={image.alt?.trim() || formData.name}
                        fill
                        sizes="80px"
                        className="object-cover"
                        placeholder={image.blurDataUrl ? 'blur' : 'empty'}
                        blurDataURL={image.blurDataUrl}
                      />
                      <button
                        type="button"
                        onClick={() => removeExistingImage(image.id)}
                        className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-label={`Remove image ${idx + 1}`}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  {imageFiles.map((image, idx) => (
                      <div key={idx} className="relative w-20 h-20 rounded-lg overflow-hidden border border-neutral-200 group bg-white">
                        <img
                          src={image.previewUrl}
                          alt={`Selected upload preview ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeNewImage(idx)}
                          className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                          aria-label={`Remove new image ${idx + 1}`}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                </div>
              )}

              {errors.images && (
                <p className="text-xs text-red-500">{errors.images}</p>
              )}
            </CardContent>
          </Card>
          {/* Variants Configuration */}
          <Card>
            <CardHeader>
              <CardTitle>Variants Configuration</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label htmlFor="edit-product-custom-size" className="block text-sm font-medium text-neutral-700 mb-1">
                  Available Sizes / Volumes <span className="text-red-500">*</span>
                </label>
                <p className="text-xs text-neutral-500 mb-3">
                  Enter any custom size/volume (e.g. 35ML, 45ml & 100ml) or click preset buttons below.
                </p>

                {/* Rectangular Text Input Box for Custom Size */}
                <div className="flex gap-2 mb-4">
                  <input
                    id="edit-product-custom-size"
                    type="text"
                    value={customSizeInput}
                    onChange={(e) => setCustomSizeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomSize();
                      }
                    }}
                    placeholder="e.g. 35ML or 45ml & 100ml"
                    className="flex-1 px-3.5 py-2.5 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-900 text-sm bg-white"
                  />
                  <Button
                    type="button"
                    onClick={() => handleAddCustomSize()}
                    icon={<Plus size={16} />}
                  >
                    Add Size
                  </Button>
                </div>

                {/* Active Selected Sizes List */}
                {selectedSizes.length > 0 && (
                  <div className="mb-4">
                    <label className="block text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-2">
                      Selected Sizes ({selectedSizes.length}):
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {selectedSizes.map((size) => (
                        <span
                          key={size}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium bg-neutral-900 text-white shadow-sm"
                        >
                          <span>{size}</span>
                          <button
                            type="button"
                            onClick={() => removeSize(size)}
                            className="hover:text-red-300 transition-colors p-0.5"
                            aria-label={`Remove ${size}`}
                          >
                            <X size={14} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {errors.sizes && (
                  <p className="mt-1 mb-3 text-xs text-red-500">{errors.sizes}</p>
                )}

                {/* Preset Quick Shortcuts */}
                <div className="pt-3 border-t border-neutral-200">
                  <p className="block text-xs font-medium text-neutral-500 mb-2">
                    Preset Quick Shortcuts:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {sizes.map((size) => {
                      const isSelected = selectedSizes.includes(size);
                      return (
                        <button
                          key={size}
                          type="button"
                          onClick={() => toggleSize(size)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                            isSelected
                              ? 'bg-neutral-900 text-white border-neutral-900'
                              : 'bg-white text-neutral-700 border-neutral-300 hover:border-neutral-400'
                          }`}
                        >
                          {isSelected ? `✓ ${size}` : `+ ${size}`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-4 border-t border-neutral-200">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-neutral-300"
              />
              <span>Publish live on storefront (uncheck to keep as Draft)</span>
            </label>
            <div className="flex items-center gap-4 ml-auto">
              <Link href="/admin/products">
                <Button type="button" variant="outline" disabled={isSubmitting}>
                  Cancel
                </Button>
              </Link>
              <Button type="submit" isLoading={isSubmitting}>
                {isSubmitting ? 'Saving Changes...' : 'Save Product Changes'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
