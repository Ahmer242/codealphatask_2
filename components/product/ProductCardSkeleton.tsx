export default function ProductCardSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading product card"
      className="flex w-full flex-col text-left"
    >
      <div className="flex w-full flex-col">
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-neutral-200">
          <div className="animate-shimmer motion-reduce:animate-none absolute inset-0" />
        </div>

        {/* Text Info Skeleton matching ProductCard (title + price) */}
        <div className="mt-3 sm:mt-3.5 flex flex-col gap-2 px-2 sm:px-2.5">
          <div className="h-5 bg-neutral-200 rounded w-3/4 animate-pulse motion-reduce:animate-none" />
          <div className="h-5 bg-neutral-200 rounded w-1/3 animate-pulse motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}
