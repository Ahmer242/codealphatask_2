'use client';

import { useState, useTransition } from 'react';
import { Check, EyeOff, MessageSquare, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { moderateReviewAction } from '@/app/admin/actions';
import AdminShell from '@/components/admin/AdminShell';
import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import type { ReviewStatus } from '@/lib/reviews';

export interface AdminReviewRow {
  id: string;
  product_id: string;
  productName: string;
  authorName: string;
  rating: number;
  title: string | null;
  body: string | null;
  is_verified: boolean;
  is_approved: boolean;
  status: ReviewStatus;
  created_at: string;
}

export default function AdminReviewsClient({
  initialReviews,
}: {
  initialReviews: AdminReviewRow[];
}) {
  const [reviews, setReviews] = useState<AdminReviewRow[]>(initialReviews);
  const [filter, setFilter] = useState<'all' | ReviewStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered = reviews.filter((r) => {
    if (filter === 'all') return true;
    return r.status === filter;
  });

  const handleModerate = (
    review: AdminReviewRow,
    action: 'approve' | 'reject' | 'delete',
  ) => {
    setBusyId(review.id);
    startTransition(async () => {
      const result = await moderateReviewAction({
        reviewId: review.id,
        productId: review.product_id,
        action,
      });

      setBusyId(null);
      if (!result.success) {
        toast.error(result.error || 'Could not update review.');
        return;
      }

      if (action === 'delete') {
        setReviews((prev) => prev.filter((item) => item.id !== review.id));
        toast.success('Review deleted.');
      } else {
        const nextStatus: ReviewStatus = action === 'approve' ? 'approved' : 'rejected';
        setReviews((prev) =>
          prev.map((item) =>
            item.id === review.id
              ? { ...item, status: nextStatus, is_approved: nextStatus === 'approved' }
              : item,
          ),
        );
        toast.success(nextStatus === 'approved' ? 'Review approved and published.' : 'Review rejected.');
      }
    });
  };

  return (
    <AdminShell activeSection="reviews" badgeLabel="Reviews">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900">Review Moderation</h1>
            <p className="text-sm text-neutral-600 mt-1">
              Approve or reject customer reviews. Product aggregates count approved reviews only.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['all', 'pending', 'approved', 'rejected'] as const).map((tab) => (
              <Button
                key={tab}
                type="button"
                size="sm"
                variant={filter === tab ? 'primary' : 'outline'}
                onClick={() => setFilter(tab)}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </Button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center">
              <MessageSquare className="mx-auto h-10 w-10 text-neutral-400 mb-3" aria-hidden="true" />
              <p className="font-semibold text-neutral-900">No customer reviews in this view</p>
              <p className="text-sm text-neutral-600 mt-1">
                Submitted customer reviews will appear here for approval before going live.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4">
            {filtered.map((review) => {
              const isBusy = isPending && busyId === review.id;
              return (
                <Card key={review.id}>
                  <CardContent className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-neutral-900">{review.productName}</span>
                        <Badge
                          variant={
                            review.status === 'approved'
                              ? 'success'
                              : review.status === 'rejected'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {review.status === 'approved'
                            ? 'Approved'
                            : review.status === 'rejected'
                              ? 'Rejected'
                              : 'Pending'}
                        </Badge>
                        {review.is_verified && <Badge variant="info">Verified Purchase</Badge>}
                      </div>
                      <p className="text-sm text-amber-700 font-medium">
                        Rating: {review.rating} / 5 • By {review.authorName}
                      </p>
                      {review.title && <p className="text-sm font-semibold text-neutral-900">{review.title}</p>}
                      {review.body && <p className="text-sm text-neutral-700 whitespace-pre-line">{review.body}</p>}
                    </div>

                    <div className="flex flex-wrap gap-2 flex-shrink-0">
                      {review.status !== 'approved' && (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleModerate(review, 'approve')}
                          icon={<Check size={15} aria-hidden="true" />}
                        >
                          Approve
                        </Button>
                      )}
                      {review.status !== 'rejected' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => handleModerate(review, 'reject')}
                          icon={<EyeOff size={15} aria-hidden="true" />}
                        >
                          Reject
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="danger"
                        disabled={isBusy}
                        onClick={() => handleModerate(review, 'delete')}
                        icon={<Trash2 size={15} aria-hidden="true" />}
                      >
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AdminShell>
  );
}
