import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Flag,
  RefreshCw,
  ShieldOff,
  Undo2,
  UserRound,
} from 'lucide-react';
import { ConfirmDestructive } from '@/components/ui/confirm-destructive';
import { Button } from '@/components/ui/button';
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
import type {
  PlatformModerationGroup,
  PlatformModerationList,
  PlatformModerationStatus,
} from '@/types';
import { toast } from 'sonner';
import { formatAdminDate } from './accountMeta';
import { auditTargetLabel, humaniseLabel } from './adminLabels';

/**
 * `/admin/reports` (Milestone 8 G6).
 *
 * A deliberately small triage queue: only content with at least one report
 * appears here, and each card is a target summary (title, publisher, reasons)
 * rather than a trip browser — no itinerary body, budget or member list is ever
 * loaded. Two decisions resolve a stack:
 *
 * - **De-list** hides the trip from every public surface and closes the reports.
 * - **Dismiss** closes the reports and restores an auto-hidden listing.
 *
 * Profiles are queue-only. Hiding a profile would silently take down every trip
 * its owner has published, so that remains a separate account action.
 */

const TABS: Array<{ value: PlatformModerationStatus; label: string }> = [
  { value: 'open', label: 'Open' },
  { value: 'hidden', label: 'De-listed' },
  { value: 'dismissed', label: 'Dismissed' },
];

const REASON_LABELS: Record<string, string> = {
  spam: 'Spam',
  harassment: 'Harassment',
  scam: 'Scam',
  privacy: 'Privacy',
  other: 'Other',
};

const reasonLabel = (reason: string): string => REASON_LABELS[reason] ?? reason;

const PAGE_SIZE = 25;

const targetTypeChip = (group: PlatformModerationGroup): string => {
  if (group.targetType === 'agency_profile') {
    return 'border-warning/40 bg-warning/10 text-warning-ink';
  }
  if (group.targetType === 'profile') {
    return 'border-info/40 bg-info/10 text-info-ink';
  }
  return 'border-admin-accent/40 bg-admin-accent/10 text-admin-accent-ink';
};

const targetTypeLabel = (group: PlatformModerationGroup): string => {
  if (group.targetType === 'agency_profile') return 'Agency';
  if (group.targetType === 'profile') return 'Profile';
  return 'Trip';
};

function targetHeading(group: PlatformModerationGroup): string {
  if (group.targetType === 'trip') {
    return group.trip?.title ?? 'Deleted trip';
  }
  if (group.targetType === 'agency_profile') {
    return group.agency?.name ?? 'Deleted agency';
  }
  return group.profile?.handle ? `@${group.profile.handle}` : group.profile?.name ?? 'Deleted profile';
}

function targetSubheading(group: PlatformModerationGroup): string {
  if (group.targetType === 'trip') {
    const trip = group.trip;
    if (!trip) return 'The trip no longer exists. Reports are kept for the audit trail.';
    const publisher = trip.publisherHandle ? `@${trip.publisherHandle}` : trip.publisherName;
    return [trip.destination, publisher, humaniseLabel(trip.visibility)]
      .filter(Boolean)
      .join(' · ');
  }
  if (group.targetType === 'agency_profile') {
    const agency = group.agency;
    if (!agency) return 'The agency no longer exists.';
    return [agency.slug, agency.city, humaniseLabel(agency.status), `${humaniseLabel(agency.profileState)} profile`]
      .filter(Boolean)
      .join(' · ');
  }
  const profile = group.profile;
  if (!profile) return 'The profile no longer exists.';
  return [profile.name, profile.email, humaniseLabel(profile.status)]
    .filter(Boolean)
    .join(' · ');
}

/** Public destination for a queued target, when it still exists. */
function publicHref(group: PlatformModerationGroup): string | null {
  if (group.targetType === 'trip' && group.trip) {
    return `/explore/${encodeURIComponent(group.targetId)}`;
  }
  if (group.targetType === 'profile' && group.profile?.handle) {
    return `/travelers/${encodeURIComponent(group.profile.handle)}`;
  }
  if (group.targetType === 'agency_profile' && group.agency?.slug) {
    return `/agencies/${encodeURIComponent(group.agency.slug)}`;
  }
  return null;
}

const AdminReports: React.FC = () => {
  const [status, setStatus] = useState<PlatformModerationStatus>('open');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PlatformModerationList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [actionTarget, setActionTarget] = useState<{
    group: PlatformModerationGroup;
    action: 'hide' | 'dismiss' | 'restore';
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .listModerationQueue(status, page, PAGE_SIZE)
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load the report queue.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [status, page, reloadKey]);

  const groups = data?.groups ?? [];
  const totals = data?.targetTotals ?? data?.totals ?? { open: 0, hidden: 0, dismissed: 0 };
  const totalTargets = data?.totalTargets ?? 0;
  const totalPages = data?.totalPages ?? 1;

  // A decision can empty the last page. Step back instead of showing an empty
  // table under a full page count.
  useEffect(() => {
    if (!loading && page > totalPages) setPage(totalPages);
  }, [loading, page, totalPages]);

  const changeStatus = (next: PlatformModerationStatus) => {
    setPage(1);
    setStatus(next);
  };

  const openAction = (
    group: PlatformModerationGroup,
    action: 'hide' | 'dismiss' | 'restore'
  ) => {
    setActionError(null);
    setActionTarget({ group, action });
  };

  const runAction = async () => {
    if (!actionTarget) return;
    const { group, action } = actionTarget;
    const label = targetHeading(group);

    try {
      setActionBusy(true);
      setActionError(null);
      if (action === 'hide') {
        await api.hideReportedContent(group.targetType, group.targetId);
      } else {
        // Restore and dismiss share the same server decision: close the reports
        // and clear the moderation marker. Only the intent differs.
        await api.dismissReportedContent(group.targetType, group.targetId);
      }
      setActionTarget(null);

      if (action === 'hide') {
        toast.success(`De-listed “${label}”.`, {
          action: {
            label: 'Undo',
            onClick: () => {
              void api
                .dismissReportedContent(group.targetType, group.targetId)
                .then(() => {
                  toast.success(`“${label}” is listed again.`);
                  reload();
                })
                .catch(() => toast.error('Could not restore that listing.'));
            },
          },
        });
      } else if (action === 'restore') {
        toast.success(`Restored “${label}”.`, {
          action: {
            label: 'Undo',
            onClick: () => {
              void api
                .hideReportedContent(group.targetType, group.targetId)
                .then(() => {
                  toast.success(`“${label}” is de-listed again.`);
                  reload();
                })
                .catch(() => toast.error('Could not de-list that listing again.'));
            },
          },
        });
      } else {
        toast.success(
          `Dismissed ${group.reportCount} report${group.reportCount === 1 ? '' : 's'} for “${label}”.`
        );
      }

      reload();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'That moderation action could not be applied.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const segmented: Array<AdminSegmentedOption<PlatformModerationStatus>> = TABS.map((tab) => ({
    ...tab,
    count: totals[tab.value],
  }));

  return (
    <div className="space-y-5">
      <AdminPageHeader
        title={
          <>
            <span
              aria-hidden
              className="grid h-8 w-8 place-items-center rounded-xl border border-border bg-card text-admin-accent-ink"
            >
              <Flag className="h-4 w-4" />
            </span>
            Reported content
          </>
        }
        description="Only content a traveller has reported appears here. Three distinct open reports hide a trip automatically while it waits for review; profiles and agency pages are always reviewed manually."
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
          ariaLabel="Report status"
          value={status}
          options={segmented}
          onChange={changeStatus}
        />
        <p className="text-xs tabular-nums text-muted-foreground">
          {totalTargets === 0
            ? 'No targets in this tab'
            : `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(
                page * PAGE_SIZE,
                totalTargets
              )} of ${totalTargets} target${totalTargets === 1 ? '' : 's'}`}
        </p>
      </div>

      {error ? (
        <AdminNotice
          tone="error"
          title="Could not load the report queue"
          action={
            <Button type="button" variant="outline" size="sm" onClick={reload}>
              Try again
            </Button>
          }
        >
          {error}
        </AdminNotice>
      ) : null}

      {loading && groups.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card">
          <AdminLoadingPanel label="Loading reports…" />
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card">
          {error ? (
            <p className="px-4 py-10 text-center text-xs text-muted-foreground">
              The queue could not be loaded. Use Try again above.
            </p>
          ) : (
            <AdminEmptyState
              icon={CheckCircle2}
              title={status === 'open' ? 'Nothing is waiting for review.' : 'Nothing in this tab.'}
              description="Reported trips, profiles and agency pages appear here as soon as a traveller flags them."
            />
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map((group) => {
            const key = `${group.targetType}:${group.targetId}`;
            const canHide = group.targetType === 'trip' && !group.hidden;
            const href = publicHref(group);

            return (
              <article key={key} className="overflow-hidden rounded-2xl border border-border bg-card">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/70 p-4 sm:p-5">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center rounded-full border px-2 py-0.5 text-overline font-semibold',
                          targetTypeChip(group)
                        )}
                      >
                        {targetTypeLabel(group)}
                      </span>
                      <h2 className="truncate text-sm font-semibold text-foreground">
                        {targetHeading(group)}
                      </h2>
                      {group.hidden ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-overline font-semibold text-destructive-ink">
                          <ShieldOff className="h-3 w-3" aria-hidden />
                          {group.targetType === 'agency_profile'
                            ? 'Hidden'
                            : group.trip?.hiddenSource === 'admin'
                              ? 'De-listed'
                              : 'Auto-hidden'}
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {targetSubheading(group)}
                    </p>
                    <p className="truncate font-mono text-xs text-muted-foreground/70">
                      {group.targetId}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {href ? (
                      <Button
                        asChild
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                      >
                        <a href={href} target="_blank" rel="noreferrer">
                          <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                          Public page
                        </a>
                      </Button>
                    ) : null}

                    {status === 'open' && canHide ? (
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full bg-destructive text-white hover:bg-destructive/90"
                        onClick={() => openAction(group, 'hide')}
                      >
                        <ShieldOff className="mr-1.5 h-3.5 w-3.5" />
                        De-list
                      </Button>
                    ) : null}

                    {status === 'open' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-full"
                        onClick={() => openAction(group, 'dismiss')}
                      >
                        <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                        Dismiss
                      </Button>
                    ) : null}

                    {status === 'hidden' && group.targetType === 'trip' && group.hidden ? (
                      <Button
                        type="button"
                        size="sm"
                        className="rounded-full bg-success text-white hover:bg-success/90"
                        onClick={() => openAction(group, 'restore')}
                      >
                        <Undo2 className="mr-1.5 h-3.5 w-3.5" />
                        Restore
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
                  {group.reasons.map((entry) => (
                    <span
                      key={entry.reason}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-xs font-semibold text-foreground"
                    >
                      {reasonLabel(entry.reason)}
                      <span className="text-muted-foreground">×{entry.count}</span>
                    </span>
                  ))}
                  <span className="text-xs text-muted-foreground">
                    {group.reportCount} report{group.reportCount === 1 ? '' : 's'} · last{' '}
                    {formatAdminDate(group.lastReportedAt)}
                  </span>
                </div>

                <div className="space-y-1.5 border-t border-border/70 bg-muted/20 p-3 sm:p-4">
                  {group.reports.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Reports were closed before this view was built.
                    </p>
                  ) : (
                    group.reports.map((report) => (
                      <div
                        key={report._id}
                        className="flex flex-wrap items-start justify-between gap-2 border-b border-border/60 pb-1.5 text-xs last:border-0 last:pb-0"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-muted-foreground">
                            <span className="font-semibold text-foreground">
                              {reasonLabel(report.reason)}
                            </span>
                            <span className="px-1 text-muted-foreground/60">·</span>
                            <span className="inline-flex items-center gap-1">
                              <UserRound className="h-3 w-3" aria-hidden />
                              {report.reporter?.label ?? 'Unknown reporter'}
                              {report.reporter?.handle ? (
                                <span className="text-muted-foreground/70">
                                  @{report.reporter.handle}
                                </span>
                              ) : null}
                            </span>
                          </p>
                          {report.evidence && <details className="mt-2 max-w-xl text-sm">
                            <summary className="cursor-pointer font-medium">Content at the time of the report</summary>
                            <p className="mt-2 whitespace-pre-wrap break-words">{report.evidence}</p>
                          </details>}
                          {report.note ? (
                            <p className="max-w-[640px] text-xs leading-relaxed text-muted-foreground">
                              “{report.note}”
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 text-xs text-muted-foreground/80">
                          {formatAdminDate(report.createdAt)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </article>
            );
          })}
          <AdminPagination
            page={data?.page ?? page}
            totalPages={totalPages}
            total={totalTargets}
            noun="target"
            loading={loading}
            onChange={setPage}
            className="mt-1 rounded-2xl border border-border bg-card"
          />
        </div>
      )}

      <ConfirmDestructive
        open={actionTarget !== null}
        onOpenChange={(next) => {
          if (!next && !actionBusy) {
            setActionTarget(null);
            setActionError(null);
          }
        }}
        tone={actionTarget?.action === 'hide' ? 'destructive' : 'warning'}
        icon={actionTarget?.action === 'restore' ? Undo2 : ShieldOff}
        title={
          actionTarget?.action === 'hide'
            ? 'De-list this trip?'
            : actionTarget?.action === 'restore'
              ? 'Restore this listing?'
              : 'Dismiss these reports?'
        }
        description={
          actionTarget?.action === 'hide'
            ? 'The trip leaves the gallery, the traveler page, cloning and join requests immediately, and every open report is closed as hidden. The owner keeps their data and is told the listing was reviewed.'
            : actionTarget?.action === 'restore'
              ? "The reports stay closed as dismissed, the moderation marker is cleared, and the trip returns to the gallery with its original publication settings. The owner's data and members are untouched."
              : actionTarget?.group.targetType === 'profile'
                ? 'The reports are closed as dismissed. The profile stays public — disable the account from Accounts if the content itself breaks the guidelines.'
                : actionTarget?.group.targetType === 'agency_profile'
                  ? 'The reports are closed as dismissed. The agency page stays public; agency profiles are never hidden automatically. Hide the directory profile from the agency record if it breaks the guidelines.'
                  : 'The reports are closed as dismissed. If the trip was hidden automatically it returns to the gallery with its original publication settings.'
        }
        detail={
          actionTarget ? (
            <>
              {targetHeading(actionTarget.group)}
              <span className="block truncate font-mono text-xs text-muted-foreground">
                {actionTarget.group.targetType} · {actionTarget.group.targetId}
              </span>
            </>
          ) : null
        }
        error={actionError}
        confirmLabel={
          actionTarget?.action === 'hide'
            ? 'De-list trip'
            : actionTarget?.action === 'restore'
              ? 'Restore listing'
              : 'Dismiss reports'
        }
        onConfirm={runAction}
        busy={actionBusy}
      />
    </div>
  );
};

export default AdminReports;
