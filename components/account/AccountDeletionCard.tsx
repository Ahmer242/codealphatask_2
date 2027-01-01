'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import Button from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import { accountDeletionSchema } from '@/lib/auth-validation';

interface DeletionRequestRecord {
  id: string;
  status: string;
  reason?: string | null;
  requested_at: string;
}

export default function AccountDeletionCard() {
  const [requestRecord, setRequestRecord] = useState<DeletionRequestRecord | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmWord, setConfirmWord] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadStatus() {
      try {
        const res = await fetch('/api/account/delete-request');
        const json = (await res.json()) as {
          success?: boolean;
          data?: DeletionRequestRecord | null;
        };
        if (!cancelled && res.ok && json.success) {
          setRequestRecord(json.data ?? null);
        }
      } catch {
        // Non-blocking on initial profile load.
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    void loadStatus();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = accountDeletionSchema.safeParse({
      reason: reason.trim() || undefined,
      confirmText: confirmWord.trim(),
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please type DELETE to confirm.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch('/api/account/delete-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const json = (await res.json()) as {
        success?: boolean;
        data?: DeletionRequestRecord;
        error?: string;
      };
      if (!res.ok || !json.success || !json.data) {
        setError(json.error || 'Could not submit deletion request.');
        return;
      }

      setRequestRecord(json.data);
      setIsExpanded(false);
      toast.success('Account deletion request submitted');
    } catch {
      setError('Unable to reach server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="border-red-200">
      <CardHeader className="bg-red-50/70 border-b border-red-200">
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg text-red-900">
          <AlertTriangle size={20} className="text-red-600" aria-hidden="true" />
          Account Privacy & Deletion
        </CardTitle>
      </CardHeader>
      <CardContent className="p-6 space-y-4">
        {isLoading ? (
          <p className="text-sm text-neutral-600">Checking account privacy status...</p>
        ) : requestRecord?.status === 'pending' ? (
          <div role="status" className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
            <CheckCircle2 size={18} className="text-amber-700 mt-0.5 flex-shrink-0" aria-hidden="true" />
            <div className="text-sm text-amber-900 space-y-1">
              <p className="font-semibold">Account deletion request received</p>
              <p>
                Submitted on{' '}
                {new Date(requestRecord.requested_at).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
                . Completed order invoices required for tax and delivery records are retained securely while personal profile data is queued for removal.
              </p>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-neutral-700">
              You can request permanent removal of your customer account profile and saved addresses. Active or completed order records are retained only as required for delivery support.
            </p>

            {!isExpanded ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setError(null);
                  setIsExpanded(true);
                }}
                className="border-red-300 text-red-700 hover:bg-red-50"
              >
                Request Account Deletion
              </Button>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4 pt-2 border-t border-neutral-200" noValidate>
                {error && (
                  <div role="alert" className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                    {error}
                  </div>
                )}

                <div>
                  <label htmlFor="delete-reason" className="block text-sm font-medium text-neutral-700 mb-1">
                    Reason (optional)
                  </label>
                  <textarea
                    id="delete-reason"
                    rows={3}
                    maxLength={500}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Optional feedback on why you are closing your account"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-neutral-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-deep-ocean"
                  />
                </div>

                <Input
                  label="Type DELETE to confirm"
                  required
                  value={confirmWord}
                  onChange={(e) => setConfirmWord(e.target.value)}
                  placeholder="DELETE"
                />

                <div className="flex flex-wrap gap-3">
                  <Button
                    type="submit"
                    isLoading={isSubmitting}
                    disabled={isSubmitting}
                    className="bg-red-600 hover:bg-red-700 text-white"
                  >
                    Submit Deletion Request
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSubmitting}
                    onClick={() => setIsExpanded(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
