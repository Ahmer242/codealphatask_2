'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Plus, X, Upload } from 'lucide-react';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import toast from 'react-hot-toast';
import { categories, sizes } from '@/lib/utils/sample-data';
import ProductContentFields from '@/components/admin/products/ProductContentFields';
import { splitContentLines, type ProductContentFormData } from '@/lib/product-content';

export default function AddProductPage() {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [imageFiles, setImageFiles] = useState<Array<{ file: File; previewUrl: string }>>([]);
  const [selectedSizes, setSelectedSizes] = useState<string[]>([]);
  const [customSizeInput, setCustomSizeInput] = useState('');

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

  const removeImage = (index: number) => {
    const image = imageFiles[index];
    if (image) URL.revokeObjectURL(image.previewUrl);
    setImageFiles((previous) => previous.filter((_, imageIndex) => imageIndex !== index));
  };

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

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (!formData.name.trim()) newErrors.name = 'Product name is required';
    if (!formData.category) newErrors.category = 'Category is required';
    if (!formData.description.trim()) newErrors.description = 'Description is required';
    if (!formData.basePrice || Number(formData.basePrice) < 0)
      newErrors.basePrice = 'Valid price is required';
    if (
      formData.comparePrice &&
      Number(formData.comparePrice) < Number(formData.basePrice || 0)
    ) {
      newErrors.comparePrice = 'Compare-at price must be greater than or equal to base price';
    }
    if (!formData.sku.trim()) newErrors.sku = 'SKU is required';
    if (!formData.inventory || Number(formData.inventory) < 0)
      newErrors.inventory = 'Valid inventory count is required';
    if (imageFiles.length === 0) newErrors.images = 'At least one product image is required';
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
      const res = await fetch('/api/products', {
        method: 'POST',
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

      const json: {
        success?: boolean;
        error?: string;
        message?: string;
        data?: { product?: { id?: string } };
      } = await res.json().catch(() => ({}));

      if (!res.ok || !json.success) {
        toast.error(json.error || 'Failed to create product');
        setIsSubmitting(false);
        return;
      }

      const productId = json.data?.product?.id;
      if (!productId) {
        toast.error('Product was created, but its ID was not returned. Check the admin product list.');
        setIsSubmitting(false);
        return;
      }

      for (const image of imageFiles) {
        const uploadData = new FormData();
        uploadData.set('file', image.file);
        uploadData.set('alt', formData.name.trim());
        const uploadResponse = await fetch(`/api/products/${productId}/images/process`, {
          method: 'POST',
          body: uploadData,
        });
        const uploadResult: { success?: boolean; error?: string } =
          await uploadResponse.json().catch(() => ({}));

        if (!uploadResponse.ok || !uploadResult.success) {
          toast.error(uploadResult.error || 'Product created, but an image could not be uploaded.');
          setIsSubmitting(false);
          router.push(`/admin/products/edit/${productId}`);
          return;
        }
      }

      toast.success(json.message || 'Product created successfully!');
      setIsSubmitting(false);
      router.push('/admin/products');
    } catch (err: unknown) {
      console.error('API product creation error:', err);
      toast.error('Network error creating product');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50">
      {/* Header */}
      <header className="bg-ivory border-b border-neutral-200 sticky top-0 z-40">
        <div className="px-6 py-4">
          <div className="flex items-center gap-4">
            <Link href="/admin/products">
              <Button variant="ghost" icon={<ArrowLeft size={18} />}>
                Back
              </Button>
            </Link>
            <h1 className="text-2xl font-bold text-neutral-900">Add New Product</h1>
          </div>
        </div>
      </header>

      {/* Main Form */}
      <div className="max-w-4xl mx-auto p-6">
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Basic Info */}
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
                placeholder="e.g. Rose Hydrating Serum"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="add-product-brand" className="block text-sm font-medium text-neutral-700 mb-1">
                    Brand
                  </label>
                  <input
                    id="add-product-brand"
                    type="text"
                    name="brand"
                    value={formData.brand}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-neutral-900 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="add-product-category" className="block text-sm font-medium text-neutral-700 mb-1">
                    Category <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="add-product-category"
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
                <label htmlFor="add-product-description" className="block text-sm font-medium text-neutral-700 mb-1">
                  Description <span className="text-red-500">*</span>
                </label>
                <textarea
                  id="add-product-description"
                  name="description"
                  rows={4}
                  value={formData.description}
                  onChange={handleChange}
                  placeholder="Describe the product details, benefits, ingredients..."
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

          {/* Pricing & Inventory */}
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
                  placeholder="AIS-RHS"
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

          {/* Product Images */}
          <Card>
            <CardHeader>
              <CardTitle>Product Images</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-neutral-500">
                Upload JPEG, PNG, or WebP files up to 5 MB. Images are converted and stored securely.
              </p>

              {/* Upload file button */}
              <div className="flex items-center gap-3">
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 bg-primary-blue border border-deeper-blue text-deep-ocean rounded-lg text-sm font-medium hover:bg-deeper-blue transition-colors">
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

              {/* Image previews and URL inputs */}
              {imageFiles.length > 0 && (
                <div className="flex flex-wrap gap-3 my-3 p-3 bg-neutral-50 rounded-lg border border-neutral-200">
                  {imageFiles.map((image, idx) => (
                      <div key={idx} className="relative w-20 h-20 rounded-lg overflow-hidden border border-neutral-200 group bg-white">
                        <img
                          src={image.previewUrl}
                          alt={`Preview ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removeImage(idx)}
                          className="absolute top-1 right-1 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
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
                <label htmlFor="add-product-custom-size" className="block text-sm font-medium text-neutral-700 mb-1">
                  Available Sizes / Volumes <span className="text-red-500">*</span>
                </label>
                <p className="text-xs text-neutral-500 mb-3">
                  Enter any custom size/volume (e.g. 35ML, 45ml & 100ml) or click preset buttons below.
                </p>

                {/* Rectangular Text Input Box for Custom Size */}
                <div className="flex gap-2 mb-4">
                  <input
                    id="add-product-custom-size"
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
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium bg-primary-blue border border-deeper-blue text-deep-ocean shadow-sm"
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
                              ? 'bg-primary-blue text-deep-ocean border-deeper-blue'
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

          {/* Form Actions */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-4 border-t border-neutral-200">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-neutral-800 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 rounded border-neutral-300"
              />
              <span>Publish live on storefront immediately (uncheck to save as Draft)</span>
            </label>
            <div className="flex items-center gap-4 ml-auto">
              <Link href="/admin/products">
                <Button type="button" variant="outline" disabled={isSubmitting}>
                  Cancel
                </Button>
              </Link>
              <Button type="submit" isLoading={isSubmitting}>
                {isSubmitting ? 'Creating Product...' : 'Create Product'}
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
