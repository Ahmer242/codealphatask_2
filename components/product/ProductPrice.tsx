import { formatPrice } from '@/lib/utils';

export interface ProductPriceProps {
  basePrice: number;
  comparePrice?: number | null;
  showSavingsBadge?: boolean;
  className?: string;
  originalPriceClassName?: string;
  discountedPriceClassName?: string;
}

export default function ProductPrice({
  basePrice,
  comparePrice,
  showSavingsBadge = false,
  className = 'flex items-baseline gap-2',
  originalPriceClassName = 'text-xs sm:text-sm text-neutral-700 line-through font-normal',
  discountedPriceClassName = 'text-sm sm:text-base font-bold text-[#1a1a1a]',
}: ProductPriceProps) {
  const isOnSale = Boolean(comparePrice && comparePrice > basePrice && comparePrice > 0);
  const percentSaved =
    isOnSale && comparePrice
      ? Math.round(((comparePrice - basePrice) / comparePrice) * 100)
      : 0;

  return (
    <div className={className}>
      {isOnSale && comparePrice ? (
        <span className={originalPriceClassName}>
          {formatPrice(comparePrice)}
        </span>
      ) : null}
      <span className={discountedPriceClassName}>
        {formatPrice(basePrice)}
      </span>
      {showSavingsBadge && percentSaved > 0 ? (
        <span className="inline-flex items-center rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
          Save {percentSaved}%
        </span>
      ) : null}
    </div>
  );
}
