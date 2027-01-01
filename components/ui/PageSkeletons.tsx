import ProductCardSkeleton from '@/components/product/ProductCardSkeleton';

function SkeletonBar({ className = '' }: { className?: string }) {
  return (
    <div
      className={`relative overflow-hidden rounded bg-neutral-200 animate-pulse motion-reduce:animate-none ${className}`}
    >
      <div className="animate-shimmer motion-reduce:animate-none absolute inset-0" />
    </div>
  );
}

export function ProductsCatalogSkeleton({ itemCount = 8 }: { itemCount?: number }) {
  return (
    <div className="min-h-screen bg-ivory" aria-busy="true" aria-label="Loading products">
      <span className="sr-only">Loading products catalog...</span>
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 py-6 sm:py-8">
        {/* Breadcrumb skeleton */}
        <div className="mb-4 flex items-center gap-2">
          <SkeletonBar className="h-4 w-12" />
          <SkeletonBar className="h-4 w-20" />
        </div>

        {/* Title + Filter bar skeleton matching ProductsClient */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-6 md:mb-8 gap-4">
          <div className="flex-1 space-y-2">
            <SkeletonBar className="h-9 sm:h-10 w-48 sm:w-56" />
            <SkeletonBar className="h-5 w-44" />
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
            <SkeletonBar className="col-span-2 h-11 rounded-lg sm:col-span-1 sm:w-40" />
            <SkeletonBar className="h-11 rounded-lg sm:w-32" />
            <SkeletonBar className="h-11 rounded-lg sm:w-32" />
            <SkeletonBar className="h-11 rounded-lg sm:w-28" />
            <SkeletonBar className="col-span-2 h-11 rounded-lg sm:col-span-4" />
          </div>
        </div>

        {/* Product Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
          {Array.from({ length: itemCount }).map((_, idx) => (
            <ProductCardSkeleton key={idx} />
          ))}
        </div>
      </div>
    </div>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div className="min-h-screen bg-ivory" aria-busy="true" aria-label="Loading product details">
      <span className="sr-only">Loading product details...</span>
      <div className="w-full px-3 sm:px-4 md:px-6 py-6 sm:py-8 md:py-12">
        <div className="max-w-7xl mx-auto">
          {/* Breadcrumbs */}
          <div className="mb-4 sm:mb-6 flex items-center gap-2">
            <SkeletonBar className="h-4 w-12" />
            <SkeletonBar className="h-4 w-24" />
            <SkeletonBar className="h-4 w-32" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 md:gap-12">
            {/* Gallery Column */}
            <div>
              <div className="relative aspect-square rounded-lg sm:rounded-xl md:rounded-2xl overflow-hidden mb-3 sm:mb-4 bg-neutral-200">
                <div className="animate-shimmer motion-reduce:animate-none absolute inset-0" />
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-4 gap-2 sm:gap-3">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <SkeletonBar key={idx} className="aspect-square rounded-md sm:rounded-lg" />
                ))}
              </div>
            </div>

            {/* Product Details Column */}
            <div className="space-y-5">
              <div className="space-y-2">
                <SkeletonBar className="h-5 w-28" />
                <SkeletonBar className="h-9 sm:h-10 w-3/4" />
              </div>

              <SkeletonBar className="h-7 w-32" />

              <div className="space-y-2 pt-2">
                <SkeletonBar className="h-4 w-12" />
                <div className="flex gap-2">
                  <SkeletonBar className="h-11 w-20 rounded-lg" />
                  <SkeletonBar className="h-11 w-20 rounded-lg" />
                </div>
              </div>

              <div className="flex items-center gap-3">
                <SkeletonBar className="h-11 flex-1 rounded-lg" />
                <SkeletonBar className="h-11 w-11 rounded-lg" />
              </div>

              <div className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-6 space-y-3">
                <SkeletonBar className="h-5 w-36" />
                <SkeletonBar className="h-4 w-full" />
                <SkeletonBar className="h-4 w-5/6" />
              </div>

              <div className="space-y-2">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <SkeletonBar key={idx} className="h-14 w-full rounded-xl" />
                ))}
              </div>
            </div>
          </div>

          <ProductReviewsSkeleton />
          <RelatedProductsSkeleton />
        </div>
      </div>
    </div>
  );
}

export function ProductReviewsSkeleton() {
  return (
    <section
      className="mt-10 sm:mt-14 border-t border-neutral-200 pt-8"
      aria-busy="true"
      aria-label="Loading customer reviews"
    >
      <span className="sr-only">Loading customer reviews...</span>
      <div className="flex items-center justify-between mb-6">
        <SkeletonBar className="h-7 w-44" />
        <SkeletonBar className="h-5 w-36" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-3"
          >
            <SkeletonBar className="h-4 w-28" />
            <SkeletonBar className="h-4 w-full" />
            <SkeletonBar className="h-4 w-4/5" />
            <SkeletonBar className="h-3 w-32" />
          </div>
        ))}
      </div>
    </section>
  );
}

export function RelatedProductsSkeleton() {
  return (
    <section
      className="mt-10 sm:mt-14 border-t border-neutral-200 pt-8"
      aria-busy="true"
      aria-label="Loading related products"
    >
      <span className="sr-only">Loading related products...</span>
      <div className="flex items-center justify-between mb-6">
        <SkeletonBar className="h-7 w-48" />
        <SkeletonBar className="h-5 w-24" />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
        {Array.from({ length: 4 }).map((_, idx) => (
          <ProductCardSkeleton key={idx} />
        ))}
      </div>
    </section>
  );
}

export function CartSkeleton() {
  return (
    <div
      className="min-h-screen bg-ivory py-6 sm:py-8 md:py-12"
      aria-busy="true"
      aria-label="Loading shopping cart"
    >
      <span className="sr-only">Loading shopping cart...</span>
      <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <SkeletonBar className="h-9 sm:h-10 w-52 mb-6 md:mb-8" />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 md:gap-8">
            <div className="lg:col-span-2 space-y-4">
              <div className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-6 space-y-6">
                {Array.from({ length: 2 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col xs:flex-row gap-3 sm:gap-4 pb-4 sm:pb-6 border-b border-neutral-200 last:border-0"
                  >
                    <SkeletonBar className="w-full xs:w-20 sm:w-24 h-32 xs:h-20 sm:h-24 rounded-lg flex-shrink-0" />
                    <div className="flex-1 space-y-2">
                      <SkeletonBar className="h-5 w-2/3" />
                      <SkeletonBar className="h-4 w-24" />
                      <SkeletonBar className="h-4 w-32" />
                    </div>
                    <div className="hidden xs:flex flex-col items-end justify-between gap-2">
                      <SkeletonBar className="h-5 w-20" />
                      <SkeletonBar className="h-11 w-32 rounded-lg" />
                    </div>
                  </div>
                ))}
              </div>
              <SkeletonBar className="h-11 w-full rounded-lg" />
            </div>

            <div className="h-fit">
              <div className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-6 space-y-4">
                <SkeletonBar className="h-7 w-40 mb-4" />
                <SkeletonBar className="h-4 w-full" />
                <SkeletonBar className="h-4 w-full" />
                <div className="border-t border-neutral-200 pt-4">
                  <SkeletonBar className="h-7 w-full" />
                </div>
                <SkeletonBar className="h-12 w-full rounded-lg" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AccountProfileTabSkeleton() {
  return (
    <div
      className="grid grid-cols-1 md:grid-cols-2 gap-6"
      aria-busy="true"
      aria-label="Loading profile details"
    >
      <span className="sr-only">Loading profile details...</span>
      {Array.from({ length: 2 }).map((_, idx) => (
        <div key={idx} className="rounded-xl border border-neutral-200 bg-white overflow-hidden">
          <div className="bg-neutral-50 border-b border-neutral-200 px-6 py-4">
            <SkeletonBar className="h-6 w-48" />
          </div>
          <div className="p-6 space-y-5">
            <SkeletonBar className="h-4 w-24" />
            <SkeletonBar className="h-5 w-48" />
            <SkeletonBar className="h-4 w-24" />
            <SkeletonBar className="h-5 w-56" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AccountOrdersTabSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading orders">
      <span className="sr-only">Loading order history...</span>
      {Array.from({ length: 2 }).map((_, idx) => (
        <div key={idx} className="rounded-xl border border-neutral-200 bg-white p-4 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <SkeletonBar className="h-6 w-40" />
              <SkeletonBar className="h-4 w-56" />
            </div>
            <SkeletonBar className="h-8 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AccountPageSkeleton() {
  return (
    <div
      className="min-h-screen bg-gradient-to-br from-neutral-50 to-neutral-100"
      aria-busy="true"
      aria-label="Loading customer account"
    >
      <span className="sr-only">Loading customer account...</span>
      <div className="bg-dusty-peach border-b border-beige">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-6">
            <SkeletonBar className="w-20 h-20 rounded-full flex-shrink-0" />
            <div className="flex-1 space-y-2">
              <SkeletonBar className="h-9 sm:h-10 w-52" />
              <SkeletonBar className="h-5 w-40" />
            </div>
            <SkeletonBar className="h-11 w-28 rounded-lg" />
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <div className="flex gap-2 mb-6 bg-white rounded-lg p-1 shadow-sm border border-neutral-200">
          <SkeletonBar className="flex-1 h-12 rounded-lg" />
          <SkeletonBar className="flex-1 h-12 rounded-lg" />
        </div>
        <AccountProfileTabSkeleton />
      </div>
    </div>
  );
}
