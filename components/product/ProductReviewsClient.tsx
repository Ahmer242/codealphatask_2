'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ShieldCheck, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import Input from '@/components/ui/Input';
import {
  createReviewSchema,
  REVIEW_BODY_MAX_LENGTH,
  REVIEW_TITLE_MAX_LENGTH,
  type ProductReviewsPagePayload,
  type ReviewSortOption,
} from '@/lib/reviews';

interface ProductReviewsClientProps {
  productId: string;
  productSlug?: string;
  initialData: ProductReviewsPagePayload;
}

export default function ProductReviewsClient({
  productId,
  productSlug,
  initialData,
}: ProductReviewsClientProps) {
  const [data, setData] = useState<ProductReviewsPagePayload>(initialData);
  const [sort, setSort] = useState<ReviewSortOption>('newest');
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [page, setPage] = useState(initialData.page);
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [rating, setRating] = useState<number>(initialData.myReview?.rating ?? 5);
  const [title, setTitle] = useState<string>(initialData.myReview?.title ?? '');
  const [body, setBody] = useState<string>(initialData.myReview?.body ?? '');
  const [honeypot, setHoneypot] = useState('');
  const [formErrors, setFormErrors] = useState<{
    rating?: string;
    title?: string;
    body?: string;
    general?: string;
  }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccessMessage, setSubmitSuccessMessage] = useState<string | null>(null);

  const starRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const fetchReviews = async (nextParams: {
    page: number;
    sort: ReviewSortOption;
    rating: number | null;
    verifiedOnly: boolean;
  }) => {
    setIsLoadingList(true);
    setListError(null);
    try {
      const sp = new URLSearchParams({
        productId,
        page: String(nextParams.page),
        pageSize: String(data.pageSize || 6),
        sort: nextParams.sort,
      });
      if (nextParams.rating !== null) sp.set('rating', String(nextParams.rating));
      if (nextParams.verifiedOnly) sp.set('verifiedOnly', 'true');

      const res = await fetch(`/api/reviews?${sp.toString()}`);
      const json = (await res.json()) as {
        success?: boolean;
        data?: ProductReviewsPagePayload;
        error?: string;
      };
      if (!res.ok || !json.success || !json.data) {
        setListError(json.error || 'Could not load reviews.');
        return;
      }
      setData(json.data);
      setPage(json.data.page);
    } catch {
      setListError('Unable to load reviews right now.');
    } finally {
      setIsLoadingList(false);
    }
  };

  const handleSortChange = (nextSort: ReviewSortOption) => {
    setSort(nextSort);
    void fetchReviews({ page: 1, sort: nextSort, rating: starFilter, verifiedOnly });
  };

  const handleStarFilterToggle = (stars: number) => {
    const nextStar = starFilter === stars ? null : stars;
    setStarFilter(nextStar);
    void fetchReviews({ page: 1, sort, rating: nextStar, verifiedOnly });
  };

  const handleVerifiedToggle = (checked: boolean) => {
    setVerifiedOnly(checked);
    void fetchReviews({ page: 1, sort, rating: starFilter, verifiedOnly: checked });
  };

  const handleClearFilters = () => {
    setStarFilter(null);
    setVerifiedOnly(false);
    setSort('newest');
    void fetchReviews({ page: 1, sort: 'newest', rating: null, verifiedOnly: false });
  };

  const handleStarKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentStar: number) => {
    let nextStar: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      nextStar = currentStar === 5 ? 1 : currentStar + 1;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      nextStar = currentStar === 1 ? 5 : currentStar - 1;
    }
    if (nextStar !== null) {
      event.preventDefault();
      setRating(nextStar);
      starRefs.current[nextStar - 1]?.focus();
    }
  };

  const isEditingPending = Boolean(data.myReview && data.myReview.status === 'pending');

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});
    setSubmitSuccessMessage(null);

    const parsed = createReviewSchema.safeParse({
      productId,
      rating,
      title,
      body,
      website: honeypot || undefined,
    });

    if (!parsed.success) {
      const nextErrors: { rating?: string; title?: string; body?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'rating' && !nextErrors.rating) nextErrors.rating = issue.message;
        if (key === 'title' && !nextErrors.title) nextErrors.title = issue.message;
        if (key === 'body' && !nextErrors.body) nextErrors.body = issue.message;
      }
      setFormErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const endpoint = '/api/reviews';
      const method = isEditingPending ? 'PATCH' : 'POST';
      const payload = isEditingPending
        ? {
            reviewId: data.myReview!.id,
            rating: parsed.data.rating,
            title: parsed.data.title,
            body: parsed.data.body,
          }
        : parsed.data;

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };

      if (!res.ok || !json.success) {
        setFormErrors({ general: json.error || 'Could not submit your review.' });
        return;
      }

      const msg = isEditingPending
        ? 'Your pending review was updated and remains queued for moderation.'
        : 'Thank you! Your review was submitted and will appear after moderation.';
      setSubmitSuccessMessage(msg);
      toast.success(msg);
      setIsFormOpen(false);
      await fetchReviews({ page, sort, rating: starFilter, verifiedOnly });
    } catch {
      setFormErrors({ general: 'Network error submitting review. Please try again.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const { aggregate } = data;
  const loginHref = productSlug
    ? `/login?next=${encodeURIComponent(`/products/${productSlug}`)}`
    : '/login';

  return (
    <section className="mt-10 sm:mt-14 border-t border-neutral-200 pt-8" aria-label="Customer reviews">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-neutral-900">Customer Reviews</h2>
          {aggregate.ratingCount > 0 ? (
            <p className="text-sm text-neutral-700 mt-1">
              Rated <span className="font-semibold text-neutral-900">{aggregate.ratingAvg.toFixed(1)}</span> out of 5 from{' '}
              {aggregate.ratingCount} {aggregate.ratingCount === 1 ? 'approved review' : 'approved reviews'}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-3">
          {data.isSignedIn ? (
            (!data.myReview || data.myReview.status === 'pending') &&
            (!data.requirePurchase || data.hasPurchased || isEditingPending) ? (
              <Button
                type="button"
                variant={isFormOpen ? 'outline' : 'primary'}
                size="sm"
                onClick={() => {
                  setFormErrors({});
                  setIsFormOpen((prev) => !prev);
                }}
              >
                {isFormOpen
                  ? 'Cancel'
                  : isEditingPending
                    ? 'Edit Pending Review'
                    : 'Write a Review'}
              </Button>
            ) : null
          ) : (
            <Link
              href={loginHref}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-900 hover:bg-neutral-50 transition-colors"
            >
              Sign in to write a review
            </Link>
          )}
        </div>
      </div>

      {/* Purchase requirement or existing review status notices */}
      {data.isSignedIn && data.requirePurchase && !data.hasPurchased && !data.myReview && (
        <p className="mb-4 rounded-xl border border-neutral-200 bg-white p-3.5 text-sm text-neutral-700">
          Verified purchase is required to submit a review for this product.
        </p>
      )}

      {data.myReview && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-neutral-200 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="text-sm text-neutral-800">
            {data.myReview.status === 'pending' && (
              <span>
                Your review (<strong>{data.myReview.rating}/5</strong> — &ldquo;{data.myReview.title}&rdquo;) is awaiting moderation approval.
              </span>
            )}
            {data.myReview.status === 'approved' && (
              <span className="inline-flex items-center gap-1.5 text-green-800">
                <CheckCircle2 size={16} aria-hidden="true" />
                Your review is published below.
              </span>
            )}
            {data.myReview.status === 'rejected' && (
              <span>Your previous review did not meet moderation guidelines.</span>
            )}
          </div>
          {data.myReview.status === 'pending' && !isFormOpen && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setRating(data.myReview?.rating ?? 5);
                setTitle(data.myReview?.title ?? '');
                setBody(data.myReview?.body ?? '');
                setIsFormOpen(true);
              }}
            >
              Edit Pending Review
            </Button>
          )}
        </div>
      )}

      {submitSuccessMessage && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900"
        >
          {submitSuccessMessage}
        </div>
      )}

      {/* Write / Edit Pending Review Form */}
      {isFormOpen && (
        <form
          onSubmit={handleSubmitReview}
          noValidate
          className="mb-8 rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 space-y-5"
        >
          <h3 className="text-lg font-bold text-neutral-900">
            {isEditingPending ? 'Edit Pending Review' : 'Write a Customer Review'}
          </h3>

          {formErrors.general && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {formErrors.general}
            </div>
          )}

          {/* Accessible Star Radio Group */}
          <div>
            <div id="review-rating-label" className="block text-sm font-medium text-neutral-800 mb-2">
              Your Rating <span className="text-red-600" aria-hidden="true">*</span>
            </div>
            <div
              role="radiogroup"
              aria-labelledby="review-rating-label"
              className="inline-flex items-center gap-1.5"
            >
              {[1, 2, 3, 4, 5].map((starValue) => {
                const selected = rating === starValue;
                const filled = starValue <= rating;
                return (
                  <button
                    key={starValue}
                    ref={(el) => {
                      starRefs.current[starValue - 1] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={`${starValue} ${starValue === 1 ? 'star' : 'stars'}`}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setRating(starValue)}
                    onKeyDown={(e) => handleStarKeyDown(e, starValue)}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-neutral-200 bg-ivory hover:border-neutral-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
                  >
                    <Star
                      size={20}
                      aria-hidden="true"
                      className={filled ? 'fill-amber-500 text-amber-500' : 'text-neutral-400'}
                    />
                  </button>
                );
              })}
            </div>
            {formErrors.rating && (
              <p role="alert" className="mt-1 text-sm text-red-600">
                {formErrors.rating}
              </p>
            )}
          </div>

          <Input
            label="Review Title"
            required
            maxLength={REVIEW_TITLE_MAX_LENGTH}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            error={formErrors.title}
            placeholder="Summarize your experience"
          />

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="review-body" className="block text-sm font-medium text-neutral-700">
                Review Details <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <span className="text-xs text-neutral-500">
                {body.length} / {REVIEW_BODY_MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="review-body"
              rows={4}
              maxLength={REVIEW_BODY_MAX_LENGTH}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              aria-invalid={formErrors.body ? true : undefined}
              aria-describedby={formErrors.body ? 'review-body-error' : 'review-body-help'}
              placeholder="Share how this product felt on your skin..."
              className={`w-full rounded-lg border px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-500 focus:outline-none focus-visible:ring-2 ${
                formErrors.body
                  ? 'border-red-500 focus-visible:ring-red-600'
                  : 'border-neutral-300 focus-visible:ring-deep-ocean'
              }`}
              required
            />
            <p id="review-body-help" className="mt-1 text-xs text-neutral-600">
              Plain text only — links and promotional URLs are automatically filtered.
            </p>
            {formErrors.body && (
              <p id="review-body-error" role="alert" className="mt-1 text-sm text-red-600">
                {formErrors.body}
              </p>
            )}
          </div>

          {/* Honeypot field */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="review-website-hp">Website</label>
            <input
              id="review-website-hp"
              name="website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
            />
          </div>

          <div className="flex items-center gap-3">
            <Button type="submit" isLoading={isSubmitting} disabled={isSubmitting}>
              {isEditingPending ? 'Save Changes' : 'Submit Review'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => setIsFormOpen(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}

      {/* Aggregate Histogram + Controls when there are approved reviews */}
      {aggregate.ratingCount === 0 ? (
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-center space-y-1">
          <p className="text-base font-semibold text-neutral-900">No reviews yet</p>
          <p className="text-sm text-neutral-600">No customer reviews yet.</p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6">
            <div className="flex flex-col justify-center items-start md:items-center text-left md:text-center border-b md:border-b-0 md:border-r border-neutral-200 pb-4 md:pb-0 md:pr-4">
              <p className="text-4xl font-bold text-neutral-900">{aggregate.ratingAvg.toFixed(1)}</p>
              <div
                className="flex items-center gap-1 my-1.5"
                role="img"
                aria-label={`Average rating ${aggregate.ratingAvg.toFixed(1)} out of 5`}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    size={16}
                    aria-hidden="true"
                    className={
                      n <= Math.round(aggregate.ratingAvg)
                        ? 'fill-amber-500 text-amber-500'
                        : 'text-neutral-300'
                    }
                  />
                ))}
              </div>
              <p className="text-xs text-neutral-600">
                Based on {aggregate.ratingCount} {aggregate.ratingCount === 1 ? 'review' : 'reviews'}
              </p>
            </div>

            <div className="md:col-span-2 space-y-2" aria-label="Rating breakdown">
              {aggregate.histogram.map((bucket) => {
                const isSelected = starFilter === bucket.stars;
                return (
                  <button
                    key={bucket.stars}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleStarFilterToggle(bucket.stars)}
                    className={`w-full flex items-center gap-3 rounded-lg px-2 py-1 text-left transition-colors ${
                      isSelected ? 'bg-neutral-100 ring-1 ring-neutral-900' : 'hover:bg-neutral-50'
                    }`}
                  >
                    <span className="text-xs font-medium text-neutral-800 w-12">
                      {bucket.stars} {bucket.stars === 1 ? 'star' : 'stars'}
                    </span>
                    <div className="flex-1 h-2.5 rounded-full bg-neutral-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-amber-500 transition-all"
                        style={{ width: `${bucket.percentage}%` }}
                      />
                    </div>
                    <span className="text-xs text-neutral-600 w-10 text-right">{bucket.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Filter & Sort Controls */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => handleVerifiedToggle(e.target.checked)}
                  className="w-4 h-4 rounded border-neutral-300"
                />
                <span>Verified purchases only</span>
              </label>

              {(starFilter !== null || verifiedOnly) && (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="text-xs font-semibold text-neutral-900 underline"
                >
                  Clear filters
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="reviews-sort-select" className="text-sm text-neutral-700">
                Sort by:
              </label>
              <select
                id="reviews-sort-select"
                value={sort}
                onChange={(e) => handleSortChange(e.target.value as ReviewSortOption)}
                className="min-h-[38px] rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm text-neutral-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
              >
                <option value="newest">Newest</option>
                <option value="highest">Highest Rating</option>
                <option value="lowest">Lowest Rating</option>
                <option value="helpful">Most Helpful</option>
              </select>
            </div>
          </div>

          {listError ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {listError}
            </div>
          ) : isLoadingList ? (
            <div aria-busy="true" className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i} className="h-36 rounded-xl border border-neutral-200 bg-white p-5 space-y-3">
                  <div className="h-4 w-24 rounded bg-neutral-200" />
                  <div className="h-4 w-48 rounded bg-neutral-200" />
                  <div className="h-12 w-full rounded bg-neutral-100" />
                </div>
              ))}
            </div>
          ) : data.reviews.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-6 text-center space-y-2">
              <p className="text-sm font-medium text-neutral-900">No reviews match the selected filters.</p>
              <Button type="button" size="sm" variant="outline" onClick={handleClearFilters}>
                Clear filters
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.reviews.map((review) => (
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
                      <p className="text-sm text-neutral-700 leading-relaxed whitespace-pre-line mb-3">
                        {review.body}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-600">
                      <span className="font-medium text-neutral-900">{review.authorName}</span>
                      {review.verified_purchase ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-800">
                          <ShieldCheck size={12} aria-hidden="true" />
                          Verified Purchase
                        </span>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>

              {data.totalPages > 1 && (
                <nav
                  aria-label="Reviews pagination"
                  className="flex items-center justify-between pt-2"
                >
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={page <= 1 || isLoadingList}
                    onClick={() =>
                      fetchReviews({ page: page - 1, sort, rating: starFilter, verifiedOnly })
                    }
                  >
                    Previous
                  </Button>
                  <span className="text-sm text-neutral-700">
                    Page {page} of {data.totalPages}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={page >= data.totalPages || isLoadingList}
                    onClick={() =>
                      fetchReviews({ page: page + 1, sort, rating: starFilter, verifiedOnly })
                    }
                  >
                    Next
                  </Button>
                </nav>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
