import { z } from 'zod';
import { getFeaturedReviews } from '@/lib/supabase/db';

const reviewSchema = z.object({
  id: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  body: z.string().nullable().optional(),
  review: z.string().nullable().optional(),
  user: z.object({ full_name: z.string().nullable() }).nullable().optional(),
  is_verified: z.boolean().optional(),
}).refine((review) => Boolean(review.body?.trim() || review.review?.trim()));

export default async function HomeReviewsSection() {
  let reviews: z.infer<typeof reviewSchema>[] = [];
  let hasError = false;

  try {
    const result: unknown = await getFeaturedReviews(3);
    const parsed = z.array(reviewSchema).safeParse(result);
    if (!parsed.success) throw new Error('The reviews data was invalid.');
    reviews = parsed.data;
  } catch (error) {
    hasError = true;
    console.error('[HomeReviewsSection] Unable to load reviews', error);
  }

  return (
    <section className="py-10 sm:py-12 md:py-16 bg-ice-blue">
      <div className="w-full px-3 sm:px-4 md:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-8 md:mb-12">
            <h2
              className="text-2xl sm:text-3xl md:text-4xl font-bold text-neutral-900 mb-2 sm:mb-4"
            >
              Customer Reviews
            </h2>
            <p
              className="text-xs sm:text-sm md:text-base text-neutral-700 max-w-2xl mx-auto"
            >
              Feedback submitted by customers
            </p>
          </div>

          {hasError ? (
            <p className="text-center text-sm text-neutral-600" role="status">Customer reviews are temporarily unavailable.</p>
          ) : reviews.length === 0 ? (
            <p className="text-center text-sm text-neutral-600">No customer reviews yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              {reviews.map((review) => {
                const userName = review.user?.full_name?.trim().replace(/\s+/g, ' ') || 'Customer';
                return (
                  <article
                    key={review.id}
                    className="flex h-full min-h-[220px] flex-col rounded-[18px] border border-black/[0.03] bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.04)] transition-shadow duration-300 hover:shadow-[0_8px_28px_rgba(0,0,0,0.07)] sm:min-h-[240px] sm:p-6 motion-reduce:transition-none"
                  >
                    <div className="mb-4 flex h-5 items-center gap-2" role="img" aria-label={`Rated ${review.rating} out of 5 stars`}>
                      {[...Array(review.rating)].map((_, index) => (
                        <span key={index} className="text-amber-600" aria-hidden="true">&#9733;</span>
                      ))}
                    </div>
                    <p className="mb-4 min-h-[5rem] flex-1 line-clamp-4 text-sm leading-relaxed text-neutral-700 sm:min-h-[6rem] sm:text-base">
                      &quot;{review.body || review.review}&quot;
                    </p>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-electric-aqua border border-glacier-blue flex items-center justify-center">
                        <span className="text-xs font-bold text-neutral-900">
                          {userName.slice(0, 1).toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <p className="font-semibold text-sm text-neutral-900">{userName}</p>
                        {review.is_verified ? (
                          <p className="text-xs text-neutral-600">Verified buyer</p>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
