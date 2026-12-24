import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, RefreshCw, Trash2, UserRound, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { AdminEmptyState, AdminLoadingPanel } from '@/components/admin/AdminEmptyState';
import { AdminNotice } from '@/components/admin/AdminNotice';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { AdminPagination } from '@/components/admin/AdminPagination';
import {
  AdminSegmented,
  type AdminSegmentedOption,
} from '@/components/admin/AdminSegmented';
import { api } from '@/services/api';
import { cn } from '@/lib/utils';
import { errorMessage } from '@/lib/errorMessage';
import type {
  PlatformDeletionRequest,
  PlatformDeletionRequestFilter,
  PlatformDeletionRequestList,
  PlatformDeletionRequestStatus,
} from '@/types';
import { formatAdminDate } from './accountMeta';

/**
 * `/admin/deletion-requests` (#38).
 *
 * Travellers file these from `/settings`, which promises a reply within two
 * business days. Pending requests come first, oldest first. Two decisions:
 *
 * - **Complete** erases the personal account (see the operations runbook).
 *   It cannot be undone, so the operator types the email to confirm.
 * - **Reject** closes the request with a note. Nothing is erased, and the
 *   traveller can file a new request.
 */

const TABS: Array<{ value: PlatformDeletionRequestFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' },
];

const STATUS_CHIP: Record<PlatformDeletionRequestStatus, string> = {
  pending: 'border-warning/40 bg-warning/10 text-warning-ink',
  approved: 'border-warning/40 bg-warning/10 text-warning-ink',
  completed: 'border-success/40 bg-success/10 text-success-ink',
  rejected: 'border-border bg-muted/60 text-muted-foreground',
};

const STATUS_LABEL: Record<PlatformDeletionRequestStatus, string> = {
  pending: 'Pending',
  completed: 'Completed',
  rejected: 'Rejected',
  approved: 'Approved',
};

const PAGE_SIZE = 25;

type Decision = 'complete' | 'reject';

const AdminDeletionRequests: React.FC = () => {
  const [status, setStatus] = useState<PlatformDeletionRequestFilter>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PlatformDeletionRequestList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [target, setTarget] = useState<{
    request: PlatformDeletionRequest;
    decision: Decision;
  } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .listDeletionRequests(status, page, PAGE_SIZE)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(errorMessage(err, 'Could not load deletion requests.'));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [status, page, reloadKey]);

  const requests = data?.requests ?? [];
  const totals = data?.totals ?? { pending: 0, completed: 0, rejected: 0 };
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;

  useEffect(() => {
    if (!loading && page > totalPages) setPage(totalPages);
  }, [loading, page, totalPages]);

  const changeStatus = (next: PlatformDeletionRequestFilter) => {
    setPage(1);
    setStatus(next);
  };

  const openDecision = (request: PlatformDeletionRequest, decision: Decision) => {
    setNote('');
    setActionError(null);
    setTarget({ request, decision });
  };

  const runDecision = async () => {
    if (!target) return;
    const { request, decision } = target;
    if (decision === 'reject' && !note.trim()) {
      setActionError('Add a note that explains the rejection.');
      return;
    }

    try {
      setBusy(true);
      setActionError(null);
      if (decision === 'complete') {
        await api.completeDeletionRequest(request._id, note);
        toast.success(`Erased the account for ${request.email}. Send them a confirmation email.`);
      } else {
        await api.rejectDeletionRequest(request._id, note);
        toast.success(`Rejected the request from ${request.email}. Email them the reason.`);
      }
      setTarget(null);
      reload();
    } catch (err) {
      setActionError(errorMessage(err, 'That decision could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  const allCount = totals.pending + totals.completed + totals.rejected;
  const segmented: Array<AdminSegmentedOption<PlatformDeletionRequestFilter>> = TABS.map(
    (tab) => ({
      ...tab,
      count: tab.value === 'all' ? allCount : totals[tab.value],
    })
  );

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={
          <>
            <span
              aria-hidden
              className="grid h-8 w-8 place-items-center rounded-xl border border-border bg-card text-admin-accent-ink"
            >
              <Trash2 className="h-4 w-4" />
            </span>
            Deletion requests
          </>
        }
        description="Travellers ask for account deletion from their settings page and expect an email reply within two business days. Pending requests are listed first, oldest first."
        actions={
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            onClick={reload}
            disabled={loading}
          >
            <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <AdminSegmented
          ariaLabel="Request status"
          value={status}
          options={segmented}
          onChange={changeStatus}
        />
        <p className="text-xs tabular-nums text-muted-foreground">
          {total === 0
            ? 'No requests in this tab'
            : `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total}`}
        </p>
      </div>

      {error ? (
        <AdminNotice
          tone="error"
          title="Could not load deletion requests"
          action={
            <Button type="button" variant="outline" size="sm" onClick={reload}>
              Try again
            </Button>
          }
        >
          {error}
        </AdminNotice>
      ) : null}

      {loading && requests.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card">
          <AdminLoadingPanel label="Loading deletion requests…" />
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card">
          {error ? (
            <p className="px-4 py-10 text-center text-xs text-muted-foreground">
              The queue could not be loaded. Use Try again above.
            </p>
          ) : (
            <AdminEmptyState
              icon={CheckCircle2}
              title={status === 'pending' || status === 'all' ? 'No requests are waiting.' : 'Nothing in this tab.'}
              description="Requests appear here as soon as a traveller sends one from their settings page."
            />
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((request) => (
            <article
              key={request._id}
              className="overflow-hidden rounded-2xl border border-border bg-card"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'inline-flex items-center rounded-full border px-2 py-0.5 text-overline font-semibold',
                        STATUS_CHIP[request.status]
                      )}
                    >
                      {STATUS_LABEL[request.status]}
                    </span>
                    <h2 className="truncate text-sm font-semibold text-foreground">
                      {request.email}
                    </h2>
                  </div>
                  <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                    <UserRound className="h-3 w-3" aria-hidden />
                    {request.name ?? 'No name'}
                    <span className="text-muted-foreground/60">·</span>
                    Requested {formatAdminDate(request.requestedAt)}
                    {request.reviewedAt ? (
                      <>
                        <span className="text-muted-foreground/60">·</span>
                        Decided {formatAdminDate(request.reviewedAt)}
                      </>
                    ) : null}
                  </p>
                  <Link
                    to={`/admin/accounts?account=${encodeURIComponent(request.userId)}`}
                    className="block truncate font-mono text-xs text-muted-foreground/70 hover:text-foreground"
                  >
                    {request.userId}
                  </Link>
                  {request.reason ? (
                    <p className="max-w-[640px] pt-1 text-xs leading-relaxed text-foreground">
                      “{request.reason}”
                    </p>
                  ) : (
                    <p className="pt-1 text-xs text-muted-foreground">No reason given.</p>
                  )}
                  {request.note ? (
                    <p className="max-w-[640px] text-xs leading-relaxed text-muted-foreground">
                      <span className="font-semibold">Note:</span> {request.note}
                    </p>
                  ) : null}
                </div>

                {request.status === 'pending' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full"
                      onClick={() => openDecision(request, 'reject')}
                    >
                      <XCircle className="mr-1.5 h-3.5 w-3.5" />
                      Reject
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="rounded-full bg-destructive text-white hover:bg-destructive/90"
                      onClick={() => openDecision(request, 'complete')}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      Complete
                    </Button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
          <AdminPagination
            page={data?.page ?? page}
            totalPages={totalPages}
            total={total}
            noun="request"
            loading={loading}
            onChange={setPage}
            className="mt-1 rounded-2xl border border-border bg-card"
          />
        </div>
      )}

      <ConfirmDestructive
        open={target !== null}
        onOpenChange={(next) => {
          if (!next && !busy) {
            setTarget(null);
            setActionError(null);
          }
        }}
        tone={target?.decision === 'complete' ? 'destructive' : 'warning'}
        icon={target?.decision === 'complete' ? Trash2 : XCircle}
        title={target?.decision === 'complete' ? 'Erase this account?' : 'Reject this request?'}
        description={
          target?.decision === 'complete'
            ? 'This cannot be undone. Personal details are removed and the account is signed out and disabled. Trips only they belong to are deleted. Shared trips they own pass to the next member and leave the gallery.'
            : 'The account is not changed. The traveller can send a new request later. Email them the reason after rejecting.'
        }
        detail={
          target ? (
            <>
              {target.request.email}
              <span className="block truncate font-mono text-xs text-muted-foreground">
                {target.request.userId}
              </span>
            </>
          ) : null
        }
        typedConfirmation={
          target?.decision === 'complete'
            ? { phrase: target.request.email, label: 'Type the email to confirm' }
            : undefined
        }
        error={actionError}
        confirmLabel={target?.decision === 'complete' ? 'Erase account' : 'Reject request'}
        onConfirm={runDecision}
        busy={busy}
      >
        <div className="space-y-1.5">
          <Label htmlFor="deletion-decision-note">
            {target?.decision === 'reject' ? 'Note (required)' : 'Note (optional)'}
          </Label>
          <Textarea
            id="deletion-decision-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={1000}
            rows={3}
            disabled={busy}
            placeholder={
              target?.decision === 'reject'
                ? 'Why the request was rejected'
                : 'Anything the next operator should know'
            }
          />
          <p className="text-xs text-muted-foreground">
            Internal only. The traveller never sees this note.
          </p>
        </div>
      </ConfirmDestructive>
    </div>
  );
};

export default AdminDeletionRequests;
