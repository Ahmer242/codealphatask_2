import { z } from '@/lib/zod-csp';

export const REVIEW_TITLE_MAX_LENGTH = 150;
export const REVIEW_BODY_MAX_LENGTH = 2000;
export const REVIEW_BODY_MIN_LENGTH = 10;

export const reviewSortSchema = z.enum(['newest', 'highest', 'lowest', 'helpful']);
export type ReviewSortOption = z.infer<typeof reviewSortSchema>;

export const reviewStatusSchema = z.enum(['pending', 'approved', 'rejected']);
export type ReviewStatus = z.infer<typeof reviewStatusSchema>;

export const reviewsListQuerySchema = z
  .object({
    productId: z.string().uuid().optional(),
    limit: z.coerce.number().int().min(1).max(20).optional(),
    page: z.coerce.number().int().min(1).max(200).default(1),
    pageSize: z.coerce.number().int().min(1).max(20).default(6),
    sort: reviewSortSchema.default('newest'),
    rating: z.coerce.number().int().min(1).max(5).optional(),
    verifiedOnly: z.enum(['true', 'false']).optional(),
  })
  .strict();

export const createReviewSchema = z
  .object({
    productId: z.string().uuid('Invalid product identifier.'),
    rating: z.number().int().min(1, 'Please select a star rating.').max(5),
    title: z
      .string()
      .trim()
      .min(2, 'Please add a short title (at least 2 characters).')
      .max(REVIEW_TITLE_MAX_LENGTH, `Title must be at most ${REVIEW_TITLE_MAX_LENGTH} characters.`),
    body: z
      .string()
      .trim()
      .min(REVIEW_BODY_MIN_LENGTH, `Please write at least ${REVIEW_BODY_MIN_LENGTH} characters.`)
      .max(REVIEW_BODY_MAX_LENGTH, `Review must be at most ${REVIEW_BODY_MAX_LENGTH} characters.`),
    website: z.string().max(200).optional(),
  })
  .strict();

export const updatePendingReviewSchema = z
  .object({
    reviewId: z.string().uuid('Invalid review identifier.'),
    rating: z.number().int().min(1, 'Please select a star rating.').max(5),
    title: z
      .string()
      .trim()
      .min(2, 'Please add a short title (at least 2 characters).')
      .max(REVIEW_TITLE_MAX_LENGTH, `Title must be at most ${REVIEW_TITLE_MAX_LENGTH} characters.`),
    body: z
      .string()
      .trim()
      .min(REVIEW_BODY_MIN_LENGTH, `Please write at least ${REVIEW_BODY_MIN_LENGTH} characters.`)
      .max(REVIEW_BODY_MAX_LENGTH, `Review must be at most ${REVIEW_BODY_MAX_LENGTH} characters.`),
  })
  .strict();

/**
 * Strips any HTML tags, control bytes, and excessive whitespace to store strict plain text only.
 */
export function sanitizeReviewPlainText(raw: string, maxLength: number): string {
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxLength);
}

const URL_SPAM_REGEX = /(https?:\/\/|www\.|\[url=|<a\s+href)/i;
const REPEATED_CHAR_SPAM_REGEX = /(.)\1{11,}/;

export function detectReviewSpam(title: string, body: string): string | null {
  const combined = `${title} ${body}`;
  if (URL_SPAM_REGEX.test(combined)) {
    return 'Links or promotional URLs are not allowed in customer reviews.';
  }
  if (REPEATED_CHAR_SPAM_REGEX.test(combined)) {
    return 'Please avoid excessive repeated characters in your review.';
  }
  return null;
}

export interface ProductReviewItem {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  verified_purchase: boolean;
  helpful_count: number;
  status: ReviewStatus;
  created_at: string | null;
  authorName: string;
}

export interface RatingHistogramBucket {
  stars: 5 | 4 | 3 | 2 | 1;
  count: number;
  percentage: number;
}

export interface ProductReviewAggregate {
  ratingAvg: number;
  ratingCount: number;
  histogram: RatingHistogramBucket[];
}

export interface ProductReviewsPagePayload {
  reviews: ProductReviewItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  aggregate: ProductReviewAggregate;
  myReview: ProductReviewItem | null;
  isSignedIn: boolean;
  requirePurchase: boolean;
  hasPurchased: boolean;
}
