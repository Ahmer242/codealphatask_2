import Link from "next/link";
import Image from "next/image";
import { getProductSlug } from "@/lib/utils";
import ProductPrice from "@/components/product/ProductPrice";

export interface ProductImage {
  id?: string;
  product_id?: string;
  url: string;
  alt?: string | null;
  position?: number;
  width?: number;
  height?: number;
  blurDataUrl?: string;
  isPrimary?: boolean;
}

export interface Product {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  brand?: string;
  base_price: number;
  compare_price?: number;
  is_active?: boolean;
  is_available?: boolean;
  inventory_count?: number;
  category?: string;
  images?: ProductImage[] | string[];
  image?: ProductImage | null;
  is_bundle?: boolean;
}

interface ProductCardProps {
  product: Product;
  headingLevel?: 'h2' | 'h3';
}

export default function ProductCard({ product, headingLevel = 'h2' }: ProductCardProps) {
  const TitleTag = headingLevel;
  // Resolve product image URL cleanly
  const getImage = (): ProductImage | null => {
    if (product.image && typeof product.image === 'object') return product.image;
    if (product.images && product.images.length > 0) {
      const first = product.images[0];
      if (typeof first === 'string') {
        return { url: first, alt: product.name };
      }
      if (first && typeof first === 'object' && first.url) return first;
    }
    return null;
  };

  const image = getImage();
  const imgUrl = image?.url.startsWith('data:') ||
    image?.url.startsWith('blob:') ||
    image?.url.startsWith('file:')
    ? '/placeholder.png'
    : image?.url || '/placeholder.png';

  const isSoldOut =
    product.is_available === false ||
    (product.inventory_count !== undefined && product.inventory_count <= 0);
  const isBundle =
    product.category === "Beauty Bundles" ||
    Boolean(product.is_bundle);
  const isOnSale = Boolean(
    product.compare_price && product.compare_price > product.base_price,
  );

  return (
    <div className="group relative flex flex-col w-full text-left">
      <Link
        href={`/products/${getProductSlug(product)}`}
        className="block w-full"
      >
        {/* Image Block: Fixed 4:5 Portrait Aspect Ratio, Sharp Corners (no border-radius, no shadow) */}
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-neutral-100">
          <Image
            src={imgUrl}
            alt={image?.alt?.trim() || product.name}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            placeholder={image?.blurDataUrl ? 'blur' : 'empty'}
            blurDataURL={image?.blurDataUrl}
          />

          {/* Badges: Top-Left (24px padding / 1.5rem offset) */}
          <div className="absolute top-3.5 left-3.5 z-10 flex flex-col items-start gap-1.5 pointer-events-none">
            {isSoldOut ? (
              <span className="rounded-sm bg-soft-blue border border-deeper-blue text-deep-ocean text-[10px] font-semibold uppercase tracking-wider px-2 py-1">
                Sold Out
              </span>
            ) : isBundle ? (
              <span className="rounded-sm bg-primary-blue border border-deeper-blue text-deep-ocean text-[10px] font-semibold uppercase tracking-wider px-2 py-1">
                Bundle
              </span>
            ) : isOnSale ? (
              <span className="rounded-full bg-electric-aqua text-deep-ocean text-[10px] font-bold uppercase tracking-wider px-2.5 py-1">
                Sale
              </span>
            ) : null}
          </div>
        </div>

        {/* Text Block: Tight spacing, left-aligned directly under image */}
        <div className="mt-3 sm:mt-3.5 flex flex-col px-2 sm:px-2.5">
          {/* Title */}
          <TitleTag className="text-[15px] sm:text-base font-medium text-deep-ocean leading-snug line-clamp-1 transition-colors group-hover:underline">
            {product.name}
          </TitleTag>

          {/* Price Row */}
          <ProductPrice
            basePrice={product.base_price}
            comparePrice={product.compare_price}
            className="mt-1.5 flex items-baseline gap-2"
            originalPriceClassName="text-xs sm:text-sm text-neutral-700 line-through font-normal"
            discountedPriceClassName="text-sm sm:text-base font-bold text-neutral-900"
          />
        </div>
      </Link>
    </div>
  );
}
