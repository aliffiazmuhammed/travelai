import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Inbox,
  Loader2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  RefreshCw,
  Receipt,
  Search,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { DataTable, type DataTableColumn } from '@/components/ui/data-table';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { AdminPagination } from '@/components/admin/AdminPagination';
import { AgencyEmptyState } from '@/components/agency/AgencyEmptyState';
import { AgencyPageHeader } from '@/components/agency/AgencyPageHeader';
import { AgencySegmented } from '@/components/agency/AgencySegmented';
import ConversationThread from '@/components/directory/ConversationThread';
import { useAgency } from '@/context/AgencyContext';
import { useAgencyAuth } from '@/context/AgencyAuthContext';
import { useEnquiryLiveRefresh } from '@/hooks/useEnquiryEvents';
import {
  AGENCY_ENQUIRY_BUDGET_LABELS,
  AGENCY_ENQUIRY_STATUSES,
  AGENCY_ENQUIRY_STATUS_LABELS,
  agencyEnquiryStatusBadgeClass,
  formatAgencyDate,
} from '@/lib/agency';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';
import type {
  AgencyEnquiry,
  AgencyEnquiryStatus,
  AgencyEnquirySummaryView,
  AgencyEnquiryUpdateInput,
  AgencyMember,
} from '@/types/agency';
import { toast } from 'sonner';

/**
 * `/agency/enquiries` (Milestone 9 D5/D6).
 *
 * The lead inbox: reads are D5, the actions are D6. A member claims a lead,
 * moves it through `new → replied → quoted → won/lost`, and converts a won lead
 * into a directory client. Conversion is idempotent server-side, so double
 * clicking is safe; the quote hand-off deep-links to the package's trip with the
 * client and party size prefilled.
 *
 * The list is workspace-addressed, so the tenant comes from the agency session
 * rather than the URL. The server scopes every read and write by `agencyId`.
 */

const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

type Filter = 'all' | 'trip-access' | AgencyEnquiryStatus;

const PAGE_SIZE = 10;

const LOST_REASON_PRESETS = [
  'Budget too high',
  'Dates did not work',
  'Chose another agency',
  'No response',
];

const FILTERS: Array<{ value: Exclude<Filter, 'trip-access'>; label: string }> = [
  { value: 'all', label: 'All' },
  ...AGENCY_ENQUIRY_STATUSES.map((status) => ({
    value: status,
    label: AGENCY_ENQUIRY_STATUS_LABELS[status],
  })),
];

function partyLabel(enquiry: AgencyEnquiry): string {
  const { adults, children } = enquiry.party;
  const parts = [`${adults} ${adults === 1 ? 'adult' : 'adults'}`];
  if (children > 0) {
    parts.push(`${children} ${children === 1 ? 'child' : 'children'}`);
  }
  return parts.join(' · ');
}

function datesLabel(enquiry: AgencyEnquiry): string {
  const { start, end, flexible } = enquiry.dates;
  if (flexible && !start) return 'Flexible dates';
  if (start && end) return `${formatAgencyDate(start)} → ${formatAgencyDate(end)}`;
  if (start) return `From ${formatAgencyDate(start)}`;
  return 'No dates given';
}

function percent(rate: number): string {
  return `${Math.round(rate * 1000) / 10}%`;
}

function TripAccessCard({ access, canGrant, busy, onGrant }: {
  access: NonNullable<AgencyEnquiry['tripAccess']>;
  canGrant: boolean;
  busy: string | null;
  onGrant: (role: 'viewer' | 'commenter') => void;
}) {
  const [role, setRole] = useState<'viewer' | 'commenter'>('viewer');
  const labels = {
    waiting: 'Awaiting trip access',
    pending: 'Invite pending',
    expired: 'Invite expired',
    joined: 'Traveller joined',
    unavailable: 'Trip access unavailable',
  };
  return (
    <section aria-label="Traveller trip access" className="space-y-2 rounded-xl border border-agency-line p-3">
      <h3 className="text-sm font-semibold">Traveller trip access</h3>
      <p role="status" className="text-xs text-agency-muted">
        {labels[access.status]}
        {access.status === 'pending'
          ? ` · ${access.role === 'viewer' ? 'Viewer' : 'Commenter'} until ${formatAgencyDate(access.expiresAt)}`
          : null}
      </p>
      {access.status === 'unavailable' ? (
        <p className="text-xs text-agency-muted">Inviting requires an active linked trip and a traveller account.</p>
      ) : null}
      {canGrant && (access.status === 'waiting' || access.status === 'expired') ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-xs font-medium">
            Access role
            <select
              className="h-9 rounded-md border border-agency-line bg-background px-2"
              value={role}
              onChange={(event) => setRole(event.target.value === 'commenter' ? 'commenter' : 'viewer')}
              disabled={busy !== null}
            >
              <option value="viewer">Viewer</option>
              <option value="commenter">Commenter</option>
            </select>
          </label>
          <Button type="button" size="sm" disabled={busy !== null} onClick={() => onGrant(role)}>
            {busy === 'grant-access' ? 'Granting access…' : 'Grant trip access'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

interface EnquiryDetailProps {
  enquiry: AgencyEnquiry;
  myId: string | null;
  canPlan: boolean;
  canAssign: boolean;
  members: AgencyMember[];
  detailLoading: boolean;
  detailError: string | null;
  busy: string | null;
  quoteHref: string | null;
  onChangeStatus: (status: AgencyEnquiryStatus) => void;
  onClaim: () => void;
  onRelease: () => void;
  onAssign: (value: string) => void;
  onConvert: () => void;
  onStartTrip: () => void;
  onRetryDelivery: () => void;
  onGrantTripAccess: (role: 'viewer' | 'commenter') => void;
  onSendReply: (body: string) => Promise<void>;
}

/**
 * One lead, opened: contact details, the thread, and the moves a member can
 * make. The desktop pane and the mobile sheet share this so the two can never
 * drift apart.
 */
const EnquiryDetail: React.FC<EnquiryDetailProps> = ({
  enquiry,
  myId,
  canPlan,
  canAssign,
  members,
  detailLoading,
  detailError,
  busy,
  quoteHref,
  onChangeStatus,
  onClaim,
  onRelease,
  onAssign,
  onConvert,
  onStartTrip,
  onRetryDelivery,
  onGrantTripAccess,
  onSendReply,
}) => (
  <div className="space-y-5">
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-xl font-semibold text-agency-ink">
          {enquiry.contact.name}
        </h2>
        <Badge
          variant="outline"
          className={cn(
            'text-xs',
            agencyEnquiryStatusBadgeClass(enquiry.status)
          )}
        >
          {AGENCY_ENQUIRY_STATUS_LABELS[enquiry.status]}
        </Badge>
        {enquiry.package ? (
          <Badge variant="secondary" className="text-xs">
            {enquiry.package.title}
          </Badge>
        ) : null}
        {enquiry.proposals?.lastDeclinedAt ? (
          <Badge
            variant="outline"
            className="gap-1 border-destructive/30 bg-destructive/10 text-xs text-destructive-ink dark:border-destructive/40 dark:bg-destructive/20"
          >
            <XCircle className="h-2.5 w-2.5" />
            Proposal declined {formatAgencyDate(enquiry.proposals.lastDeclinedAt)}
          </Badge>
        ) : null}
      </div>
      {enquiry.delivery && (
        <div className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
          {enquiry.delivery.inApp === 'shared' && <Badge variant="outline">Shared in enquiry</Badge>}
          {enquiry.delivery.inApp === 'failed' && (
            <>
              <span>Share failed</span>
              {canPlan && (
                <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={onRetryDelivery}>
                  {busy === 'retry-delivery' ? 'Retrying…' : 'Retry'}
                </Button>
              )}
            </>
          )}
          {enquiry.delivery.pdf && (
            <Badge variant="outline">{enquiry.delivery.pdf === 'sent' ? 'Sent externally' : 'PDF link ready to send'}</Badge>
          )}
        </div>
      )}
      <p className="text-xs text-agency-muted">
        {enquiry.createdAt
          ? `Received ${formatAgencyDate(enquiry.createdAt)}`
          : 'Received'}
        {enquiry.source === 'package' ? ' from a package card' : ' from your profile'}
        {enquiry.consentAt
          ? ` · consent recorded ${formatAgencyDate(enquiry.consentAt)}`
          : ''}
      </p>
    </div>

    <div className="grid gap-2 rounded-xl border border-agency-line p-3 text-xs sm:grid-cols-2">
      <a
        href={`mailto:${enquiry.contact.email}`}
        className="inline-flex items-center gap-1.5 text-agency-ink/80 hover:text-agency-accent-ink"
      >
        <Mail className="h-3.5 w-3.5 text-agency-muted" />
        {enquiry.contact.email}
      </a>
      {enquiry.contact.phone ? (
        <a
          href={`tel:${enquiry.contact.phone}`}
          className="inline-flex items-center gap-1.5 text-agency-ink/80 hover:text-agency-accent-ink"
        >
          <Phone className="h-3.5 w-3.5 text-agency-muted" />
          {enquiry.contact.phone}
        </a>
      ) : null}
      <span className="inline-flex items-center gap-1.5 text-agency-ink/80">
        <Users className="h-3.5 w-3.5 text-agency-muted" />
        {partyLabel(enquiry)}
      </span>
      <span className="inline-flex items-center gap-1.5 text-agency-ink/80">
        <CalendarDays className="h-3.5 w-3.5 text-agency-muted" />
        {datesLabel(enquiry)}
      </span>
      {enquiry.budgetBand ? (
        <span className="inline-flex items-center gap-1.5 text-agency-ink/80">
          <Wallet className="h-3.5 w-3.5 text-agency-muted" />
          {AGENCY_ENQUIRY_BUDGET_LABELS[enquiry.budgetBand]}
        </span>
      ) : null}
      <span className="inline-flex items-center gap-1.5 text-agency-ink/80">
        <UserCheck className="h-3.5 w-3.5 text-agency-muted" />
        {enquiry.assignee
          ? enquiry.assignee.id === myId
            ? 'Claimed by you'
            : `Claimed by ${enquiry.assignee.name}`
          : 'Unclaimed'}
      </span>
    </div>

    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-agency-muted">
          <MessageSquare className="h-3.5 w-3.5" />
          Conversation
        </p>
        {enquiry.unread.agency > 0 ? (
          <Badge variant="secondary" className="text-xs">
            {enquiry.unread.agency} unread
          </Badge>
        ) : enquiry.replyCount > 0 ? (
          <span className="text-xs text-agency-muted">
            {enquiry.replyCount} {enquiry.replyCount === 1 ? 'reply' : 'replies'}
          </span>
        ) : null}
      </div>

      {detailLoading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-agency-line py-10 text-xs text-agency-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading the thread…
        </div>
      ) : detailError ? (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-medium text-destructive-ink dark:border-destructive/40 dark:bg-destructive/20">
          {detailError}
        </p>
      ) : (
        <ConversationThread
          messages={enquiry.messages ?? []}
          viewer="agency"
          opening={{
            authorName: enquiry.contact.name,
            body: enquiry.message,
            createdAt: enquiry.createdAt,
          }}
          canReply={canPlan}
          onSend={onSendReply}
          placeholder={`Reply to ${enquiry.contact.name}…`}
          emptyHint="No reply yet. The traveller sees your answer in their conversation."
        />
      )}

      {enquiry.conversationExpiresAt ? (
        <p className="text-xs text-agency-muted">
          The traveller's private guest link works until{' '}
          {formatAgencyDate(enquiry.conversationExpiresAt)}.
        </p>
      ) : null}
    </div>

    {enquiry.tripAccess ? (
      <TripAccessCard
        key={enquiry.id}
        access={enquiry.tripAccess}
        canGrant={canAssign}
        busy={busy}
        onGrant={onGrantTripAccess}
      />
    ) : null}

    {enquiry.status === 'lost' && enquiry.lostReason ? (
      <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive-ink dark:border-destructive/40 dark:bg-destructive/20">
        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          <span className="font-semibold">Lost:</span> {enquiry.lostReason}
        </span>
      </div>
    ) : null}

    <div className="space-y-1 text-xs text-agency-muted">
      <p className="font-medium text-agency-ink/80">Timeline</p>
      {enquiry.repliedAt ? <p>Replied {formatAgencyDate(enquiry.repliedAt)}</p> : null}
      {enquiry.convertedAt ? (
        <p>Converted {formatAgencyDate(enquiry.convertedAt)}</p>
      ) : null}
      <p className="flex items-center gap-1">
        <MapPin className="h-3 w-3" />
        Contact details are visible to this workspace only.
      </p>
    </div>

    {canPlan ? (
      <div className="space-y-3 rounded-xl border border-agency-line p-3" >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold">Status</p>
          <Select
            value={enquiry.status}
            onValueChange={(value) => onChangeStatus(value as AgencyEnquiryStatus)}
            disabled={busy !== null}
          >
            <SelectTrigger className="h-8 w-[150px] text-xs" aria-label="Enquiry status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AGENCY_ENQUIRY_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {AGENCY_ENQUIRY_STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!enquiry.assignedTo ? (
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={onClaim}
              disabled={busy !== null || !myId}
            >
              {busy === 'claim' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserPlus className="h-3.5 w-3.5" />
              )}
              Claim
            </Button>
          ) : enquiry.assignedTo === myId || canAssign ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRelease}
              disabled={busy !== null}
            >
              Release
            </Button>
          ) : null}

          {canAssign ? (
            <Select
              value={enquiry.assignedTo ?? 'unassigned'}
              onValueChange={onAssign}
              disabled={busy !== null}
            >
              <SelectTrigger className="h-8 w-[180px] text-xs" aria-label="Assign this enquiry">
                <SelectValue placeholder="Assign to…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned">Unassigned</SelectItem>
                {members.map((member) => (
                  <SelectItem key={member.userId} value={member.userId}>
                    {member.userId === myId ? 'You' : member.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-agency-line pt-3" >
          {enquiry.client ? (
            <Badge
              variant="outline"
              className="gap-1 border-agency-accent/30 bg-agency-accent-soft text-xs text-agency-accent-ink"
            >
              <BriefcaseBusiness className="h-3 w-3" />
              {enquiry.client.name}
            </Badge>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={onConvert}
              disabled={busy !== null}
            >
              {busy === 'convert' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UserCheck className="h-3.5 w-3.5" />
              )}
              Convert to client
            </Button>
          )}

          {quoteHref ? (
            <Button asChild size="sm" className="gap-1.5">
              <Link to={quoteHref}>
                <Receipt className="h-3.5 w-3.5" />
                Open linked trip
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              className="gap-1.5"
              onClick={onStartTrip}
              disabled={busy !== null}
            >
              {busy === 'trip' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Receipt className="h-3.5 w-3.5" />
              )}
              Start a trip
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
        {!quoteHref ? (
          <p className="text-xs text-agency-muted">
            {enquiry.client
              ? enquiry.package
                ? 'No client trip is linked to this lead yet. Starting one opens a copy of the package plan with these dates, ready to quote.'
                : 'Start a trip with these dates and add the first itinerary day.'
              : enquiry.package
                ? 'Starting a trip turns this lead into a client and opens a copy of the package plan with these dates, ready to quote.'
                : 'Starting a trip creates a client and opens the itinerary with these dates.'}
          </p>
        ) : null}
      </div>
    ) : (
      <p className="rounded-xl border border-dashed border-agency-line p-3 text-xs text-agency-muted">
        Viewers can read the inbox. Ask an owner, admin or planner to reply,
        claim or quote a lead.
      </p>
    )}
  </div>
);

const AgencyEnquiries: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeAgency, activeAgencyId, refreshEnquiryBadge } = useAgency();
  const { user } = useAgencyAuth();
  const role = activeAgency?.role;
  const canPlan = role === 'owner' || role === 'admin' || role === 'planner';
  const canAssign = role === 'owner' || role === 'admin';
  const myId = user?._id ?? null;

  const [enquiries, setEnquiries] = useState<AgencyEnquiry[]>([]);
  const [filter, setFilter] = useState<Filter>('all');
  const accessQueue = filter === 'trip-access' && canAssign;
  const statusFilter = filter === 'trip-access' ? (accessQueue ? 'won' : undefined)
    : filter === 'all' ? undefined : filter;
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [owner, setOwner] = useState<'all' | 'me' | 'unassigned'>('all');
  const [sort, setSort] = useState<'newest' | 'activity' | 'oldest'>('newest');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [summary, setSummary] = useState<AgencyEnquirySummaryView | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(true);

  const [selected, setSelected] = useState<AgencyEnquiry | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [members, setMembers] = useState<AgencyMember[]>([]);
  const [lostTarget, setLostTarget] = useState<AgencyEnquiry | null>(null);
  const [lostReason, setLostReason] = useState('');
  const [bulkLostOpen, setBulkLostOpen] = useState(false);
  const [bulkLostReason, setBulkLostReason] = useState('');

  // Newer reads win: a quiet live refresh can overlap the first page load, and
  // an older response must never overwrite a fresher list or thread.
  const requestSeq = useRef(0);
  // The API pages by cursor, so each page start is remembered as you walk
  // forward; Previous just reuses the cursor that opened the earlier page.
  const cursorRef = useRef<Array<string | null>>([null]);
  const detailSeq = useRef(0);
  // The thread is on screen when a lead is open in the drawer.
  const detailOpen = Boolean(selected) && sheetOpen;
  // Read by the live callback, which runs outside React's render cycle.
  const selectedIdRef = useRef<string | null>(null);
  const detailOpenRef = useRef(false);
  selectedIdRef.current = selected?.id ?? null;
  detailOpenRef.current = detailOpen;

  /**
   * `quiet` is the live/poll path: it refreshes the counters in place without
   * the spinner and keeps the last known numbers when the read fails. The read
   * also feeds the nav badge, which shares this count with the context.
   */
  const loadSummary = useCallback(
    async (quiet = false) => {
      if (!quiet) setSummaryLoading(true);
      try {
        const next = await refreshEnquiryBadge();
        if (next) setSummary(next);
      } catch {
        // Counters are secondary: a failed summary must not hide the inbox.
      } finally {
        if (!quiet) setSummaryLoading(false);
      }
    },
    [refreshEnquiryBadge]
  );

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, reloadKey]);

  // C-26 triage search. Debounced so a pasted name does not fire per keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
      cursorRef.current = [null];
      setPageIndex(0);
      setSelectedIds(new Set());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  /**
   * `quiet` keeps the rows already on screen: a live refresh that fails must not
   * replace a working inbox with an error card.
   */
  const loadPage = useCallback(
    async (quiet: boolean) => {
      const seq = ++requestSeq.current;
      if (!quiet) {
        setLoading(true);
        setError(null);
      }
      try {
        const page = await api.getAgencyEnquiries({
          status: statusFilter,
          queue: accessQueue ? 'trip-access' : undefined,
          q: debouncedQuery || undefined,
          owner,
          sort,
          cursor: cursorRef.current[pageIndex] ?? undefined,
          limit: PAGE_SIZE,
        });
        if (seq !== requestSeq.current) return;
        setEnquiries(page.enquiries);
        setTotal(page.total);
        // Keep the cursor that opens this page and the one that opens the next
        // page; everything after that is invalidated by this read.
        const cursors = cursorRef.current.slice(0, pageIndex + 1);
        if (page.nextCursor) cursors[pageIndex + 1] = page.nextCursor;
        cursorRef.current = cursors;
        setError(null);
      } catch (err) {
        if (seq !== requestSeq.current || quiet) return;
        setError(errorMessage(err, 'Could not load enquiries right now.'));
        setEnquiries([]);
      } finally {
        // Clear the spinner even when a fresher quiet read already won the race.
        if (!quiet) setLoading(false);
      }
    },
    [accessQueue, statusFilter, pageIndex, debouncedQuery, owner, sort]
  );

  useEffect(() => {
    void loadPage(false);
  }, [loadPage, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // A status change can shrink the filtered set under the open page; step back
  // to the last page that still exists rather than showing an empty table.
  useEffect(() => {
    if (pageIndex > totalPages - 1) {
      setPageIndex(Math.max(0, totalPages - 1));
    }
  }, [pageIndex, totalPages]);

  const changeFilter = (value: Filter) => {
    cursorRef.current = [null];
    setPageIndex(0);
    setSelectedIds(new Set());
    setFilter(value);
  };

  const changePage = (nextPage: number) => {
    const clamped = Math.max(0, Math.min(nextPage, totalPages - 1));
    if (clamped !== pageIndex) {
      setSelectedIds(new Set());
      setPageIndex(clamped);
    }
  };

  const changeOwner = (value: 'all' | 'me' | 'unassigned') => {
    cursorRef.current = [null];
    setPageIndex(0);
    setSelectedIds(new Set());
    setOwner(value);
  };

  const changeSort = (value: 'newest' | 'activity' | 'oldest') => {
    cursorRef.current = [null];
    setPageIndex(0);
    setSelectedIds(new Set());
    setSort(value);
  };

  useEffect(() => {
    if (!canAssign || !activeAgencyId) return;
    let cancelled = false;
    void api
      .getAgencyMembers(activeAgencyId)
      .then((result) => {
        if (!cancelled) setMembers(result.members || []);
      })
      .catch(() => {
        /* the claim button still works without the assignee picker */
      });
    return () => {
      cancelled = true;
    };
  }, [activeAgencyId, canAssign]);

  // A client row links back to the lead it came from: `/agency/enquiries?enquiry=<id>`
  // opens that thread straight away, then drops the parameter so a reload lands
  // on a plain inbox.
  const deepLinkEnquiryId = searchParams.get('enquiry');
  useEffect(() => {
    if (!deepLinkEnquiryId || !activeAgencyId) return;
    let cancelled = false;
    void api
      .getAgencyEnquiry(deepLinkEnquiryId)
      .then((result) => {
        if (cancelled) return;
        setSelected(result.enquiry);
        setSheetOpen(true);
      })
      .catch(() => {
        if (!cancelled) {
          toast.error('That enquiry is no longer in this inbox.');
        }
      })
      .finally(() => {
        if (cancelled) return;
        const next = new URLSearchParams(searchParams);
        next.delete('enquiry');
        setSearchParams(next, { replace: true });
      });
    return () => {
      cancelled = true;
    };
  }, [deepLinkEnquiryId, activeAgencyId, searchParams, setSearchParams]);

  // Reading a lead's thread is reading it (D8): the detail GET returns the
  // messages and stamps the agency's read receipts, so the badge clears as the
  // sheet opens — and again when a live frame says the traveller replied while
  // the thread is on screen.
  const loadDetail = useCallback(async (id: string, quiet: boolean) => {
    const seq = ++detailSeq.current;
    if (!quiet) {
      setDetailLoading(true);
      setDetailError(null);
    }
    try {
      const result = await api.getAgencyEnquiry(id);
      if (seq !== detailSeq.current || selectedIdRef.current !== id) return;
      setSelected((prev) =>
        prev && prev.id === result.enquiry.id ? result.enquiry : prev
      );
      setEnquiries((prev) =>
        prev.map((row) =>
          row.id === result.enquiry.id
            ? {
                ...row,
                status: result.enquiry.status,
                unread: result.enquiry.unread,
                replyCount: result.enquiry.replyCount,
                lastMessageAt: result.enquiry.lastMessageAt,
                lastMessageBy: result.enquiry.lastMessageBy,
              }
            : row
        )
      );
      if (quiet) setDetailError(null);
      // Reading the thread clears its unread reply, which is part of what the
      // badge counts. Quiet refreshes are followed by `refreshLive`'s own
      // summary read, so only the open itself needs to ask again.
      if (!quiet) void loadSummary(true);
    } catch (err) {
      if (seq !== detailSeq.current || quiet) return;
      setDetailError(errorMessage(err, 'Could not open this conversation.'));
    } finally {
      if (!quiet) setDetailLoading(false);
    }
  }, [loadSummary]);

  useEffect(() => {
    if (!detailOpen || !selected?.id) return;
    void loadDetail(selected.id, false);
    // `selected` is replaced by this effect's own result, so only its identity
    // should trigger a reload.
  }, [detailOpen, selected?.id, loadDetail]);

  // R3: new leads, traveller replies, read receipts and status changes arrive
  // as frames. One quiet resync covers the counters and the list; a thread that
  // is on screen re-reads itself, which is also what clears its unread badge.
  const refreshLive = useCallback(async () => {
    const openId = detailOpenRef.current ? selectedIdRef.current : null;
    // Read the open thread first: that GET stamps the receipts, so the list
    // read that follows cannot put a stale unread badge back on the row.
    if (openId) await loadDetail(openId, true);
    await Promise.all([loadPage(true), loadSummary(true)]);
  }, [loadPage, loadSummary, loadDetail]);

  const liveMode = useEnquiryLiveRefresh(refreshLive, {
    enabled: Boolean(activeAgencyId),
    channel: 'agency',
    streamKey: activeAgencyId ?? undefined,
  });

  const applyUpdate = useCallback(
    async (enquiry: AgencyEnquiry, payload: AgencyEnquiryUpdateInput, label: string) => {
      setBusy(label);
      try {
        const result = await api.updateAgencyEnquiry(enquiry.id, payload);
        const updated = result.enquiry;
        // A claim or conversion answers with the lead, not always with its
        // thread: merge so the open sheet keeps what it is already showing.
        setSelected((prev) =>
          prev && prev.id === updated.id ? { ...prev, ...updated } : updated
        );
        setEnquiries((prev) => {
          const next = prev.map((row) => (row.id === updated.id ? updated : row));
          if (statusFilter && updated.status !== statusFilter) {
            return next.filter((row) => row.id !== updated.id);
          }
          return next;
        });
        if (statusFilter && updated.status !== statusFilter) {
          setTotal((count) => Math.max(0, count - 1));
        }
        if (result.claimed) toast.success('Enquiry claimed.');
        await loadSummary();
      } catch (err) {
        toast.error(errorMessage(err, 'Could not update this enquiry.'));
      } finally {
        setBusy(null);
      }
    },
    [statusFilter, loadSummary]
  );

  const convert = useCallback(
    async (enquiry: AgencyEnquiry) => {
      setBusy('convert');
      try {
        const result = await api.convertAgencyEnquiry(enquiry.id);
        const updated = result.enquiry;
        setSelected((prev) =>
          prev && prev.id === updated.id ? { ...prev, ...updated } : updated
        );
        setEnquiries((prev) => {
          const next = prev.map((row) => (row.id === updated.id ? updated : row));
          if (statusFilter && updated.status !== statusFilter) {
            return next.filter((row) => row.id !== updated.id);
          }
          return next;
        });
        toast.success(
          result.created
            ? 'Client created from this enquiry.'
            : 'Existing client linked to this enquiry.'
        );
        await loadSummary();
      } catch (err) {
        toast.error(errorMessage(err, 'Could not convert this enquiry.'));
      } finally {
        setBusy(null);
      }
    },
    [statusFilter, loadSummary]
  );

  const openEnquiry = (enquiry: AgencyEnquiry) => {
    setSelected(enquiry);
    setSheetOpen(true);
  };

  const startTrip = useCallback(
    async (enquiry: AgencyEnquiry) => {
      setBusy('trip');
      try {
        const result = await api.startAgencyEnquiryTrip(enquiry.id);
        setSelected(result.enquiry);
        setEnquiries((prev) =>
          prev.map((row) =>
            row.id === result.enquiry.id ? result.enquiry : row
          )
        );
        await loadSummary();
        const params = new URLSearchParams({
          fromEnquiry: '1',
          ...(result.clientId ? { client: result.clientId } : {}),
          adults: String(result.enquiry.party.adults),
          children: String(result.enquiry.party.children),
        });
        navigate(`/agency/trips/${result.tripId}?${params.toString()}`);
      } catch (err) {
        toast.error(
          errorMessage(err, 'Could not start a trip from this enquiry.')
        );
      } finally {
        setBusy(null);
      }
    },
    [loadSummary, navigate]
  );

  const retryDelivery = async () => {
    if (!activeAgencyId || !selected?.tripId || !selected.delivery || busy) return;
    const enquiryId = selected.id;
    setBusy('retry-delivery');
    try {
      await api.shareAgencyQuote(activeAgencyId, selected.tripId, selected.delivery.quoteId);
      await Promise.all([loadDetail(enquiryId, true), loadPage(true), loadSummary()]);
      toast.success('Shared in enquiry.');
    } catch (error) {
      toast.error(errorMessage(error, 'Could not share the proposal. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  const grantTripAccess = async (accessRole: 'viewer' | 'commenter') => {
    if (!selected || !canAssign || busy) return;
    const enquiryId = selected.id;
    setBusy('grant-access');
    try {
      await api.grantEnquiryTripAccess(enquiryId, accessRole);
      await Promise.all([loadDetail(enquiryId, true), loadPage(true)]);
    } catch (error) {
      toast.error(errorMessage(error, 'Could not grant trip access. Try again.'));
    } finally {
      setBusy(null);
    }
  };

  // Status moves are available from a row and from the open thread. A loss
  // always asks for the reason first, whichever surface started it.
  const requestStatusChange = (
    enquiry: AgencyEnquiry,
    status: AgencyEnquiryStatus
  ) => {
    if (status === 'lost') {
      setLostReason(enquiry.lostReason ?? '');
      setLostTarget(enquiry);
      return;
    }
    void applyUpdate(enquiry, { status }, `status-${status}`);
  };

  const confirmLost = () => {
    if (!lostTarget) return;
    const reason = lostReason.trim();
    if (!reason) return;
    const target = lostTarget;
    setLostTarget(null);
    void applyUpdate(target, { status: 'lost', lostReason: reason }, 'status-lost');
  };

  const claim = () => {
    if (!selected || !myId) return;
    void applyUpdate(selected, { assigneeId: myId }, 'claim');
  };

  const release = () => {
    if (!selected) return;
    void applyUpdate(selected, { assigneeId: null }, 'release');
  };

  const assignTo = (value: string) => {
    if (!selected) return;
    void applyUpdate(
      selected,
      { assigneeId: value === 'unassigned' ? null : value },
      'assign'
    );
  };

  const assignEnquiry = (enquiry: AgencyEnquiry, value: string) => {
    void applyUpdate(
      enquiry,
      { assigneeId: value === 'unassigned' ? null : value },
      'assign'
    );
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIds(new Set(enquiries.map((e) => e.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  const undoBulk = async (
    previous: Array<{ id: string; status: AgencyEnquiryStatus; assignedTo: string | null }>
  ) => {
    try {
      await Promise.all(
        previous.map((item) =>
          api.updateAgencyEnquiry(item.id, {
            status: item.status,
            assigneeId: item.assignedTo,
          })
        )
      );
      toast.success('Batch update undone.');
      void loadPage(true);
      void loadSummary(true);
    } catch {
      toast.error('Could not undo that batch update.');
    }
  };

  const bulkClaim = async () => {
    if (selectedIds.size === 0 || !myId) return;
    setBulkBusy(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await api.bulkUpdateAgencyEnquiries({
        action: 'claim',
        ids,
      });
      toast.success(`Claimed ${res.updated} ${res.updated === 1 ? 'enquiry' : 'enquiries'}.`, {
        action: res.previous?.length
          ? {
              label: 'Undo',
              onClick: () => {
                void undoBulk(res.previous);
              },
            }
          : undefined,
      });
      setSelectedIds(new Set());
      await Promise.all([loadPage(true), loadSummary(true)]);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not claim selected enquiries.'));
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkAssign = async (assigneeId: string | null) => {
    if (selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await api.bulkUpdateAgencyEnquiries({
        action: 'assign',
        ids,
        assigneeId,
      });
      const assigneeName = assigneeId
        ? members.find((m) => m.userId === assigneeId)?.label ?? 'teammate'
        : 'unassigned';
      toast.success(
        `Assigned ${res.updated} ${res.updated === 1 ? 'enquiry' : 'enquiries'} to ${assigneeName}.`,
        {
          action: res.previous?.length
            ? {
                label: 'Undo',
                onClick: () => {
                  void undoBulk(res.previous);
                },
              }
            : undefined,
        }
      );
      setSelectedIds(new Set());
      await Promise.all([loadPage(true), loadSummary(true)]);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not assign selected enquiries.'));
    } finally {
      setBulkBusy(false);
    }
  };

  const bulkStatus = async (status: AgencyEnquiryStatus) => {
    if (selectedIds.size === 0) return;
    if (status === 'lost') {
      setBulkLostReason('');
      setBulkLostOpen(true);
      return;
    }
    setBulkBusy(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await api.bulkUpdateAgencyEnquiries({
        action: 'status',
        ids,
        status,
      });
      toast.success(
        `Updated ${res.updated} ${res.updated === 1 ? 'enquiry' : 'enquiries'} to ${AGENCY_ENQUIRY_STATUS_LABELS[status]}.`,
        {
          action: res.previous?.length
            ? {
                label: 'Undo',
                onClick: () => {
                  void undoBulk(res.previous);
                },
              }
            : undefined,
        }
      );
      setSelectedIds(new Set());
      await Promise.all([loadPage(true), loadSummary(true)]);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update status for selected enquiries.'));
    } finally {
      setBulkBusy(false);
    }
  };

  const confirmBulkLost = async () => {
    const reason = bulkLostReason.trim();
    if (!reason || selectedIds.size === 0) return;
    setBulkBusy(true);
    try {
      const ids = Array.from(selectedIds);
      const res = await api.bulkUpdateAgencyEnquiries({
        action: 'status',
        ids,
        status: 'lost',
        lostReason: reason,
      });
      setBulkLostOpen(false);
      toast.success(
        `Marked ${res.updated} ${res.updated === 1 ? 'enquiry' : 'enquiries'} as lost.`,
        {
          action: res.previous?.length
            ? {
                label: 'Undo',
                onClick: () => {
                  void undoBulk(res.previous);
                },
              }
            : undefined,
        }
      );
      setSelectedIds(new Set());
      await Promise.all([loadPage(true), loadSummary(true)]);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not mark selected enquiries as lost.'));
    } finally {
      setBulkBusy(false);
    }
  };

  const resetTriageFilters = () => {
    setQuery('');
    setDebouncedQuery('');
    setOwner('all');
    setSort('newest');
    cursorRef.current = [null];
    setPageIndex(0);
    setSelectedIds(new Set());
  };

  const hasActiveFilters = Boolean(query || owner !== 'all' || sort !== 'newest');

  const sendReply = useCallback(
    async (body: string) => {
      if (!selected) return;
      const result = await api.sendAgencyEnquiryMessage(selected.id, body);
      const conversation = result.conversation;
      const patch = {
        status: conversation.status,
        repliedAt: conversation.repliedAt,
        messages: conversation.messages,
        unread: conversation.unread,
        lastMessageAt: conversation.lastMessageAt,
        lastMessageBy: conversation.lastMessageBy,
        replyCount: conversation.messages.length,
      };
      setSelected((prev) =>
        prev && prev.id === conversation.id ? { ...prev, ...patch } : prev
      );
      setEnquiries((prev) => {
        const next = prev.map((row) =>
          row.id === conversation.id ? { ...row, ...patch } : row
        );
        if (statusFilter && conversation.status !== statusFilter) {
          return next.filter((row) => row.id !== conversation.id);
        }
        return next;
      });
      if (statusFilter && conversation.status !== statusFilter) {
        setTotal((count) => Math.max(0, count - 1));
      }
      await loadSummary();
    },
    [statusFilter, loadSummary, selected]
  );

  // Always quote on the client's own trip. A package's source trip is the
  // catalogue copy behind the public package and must never receive a quote or
  // a proposal; until a client trip exists the drawer offers "Start a trip".
  const quoteHref = useMemo(() => {
    if (!selected?.client || !selected.tripId) return null;
    const params = new URLSearchParams({
      fromEnquiry: '1',
      client: selected.client.id,
      adults: String(selected.party.adults),
      children: String(selected.party.children),
    });
    return `/agency/trips/${selected.tripId}?${params.toString()}`;
  }, [selected]);

  const summaryCards = [
    {
      label: 'New leads',
      value: summary ? String(summary.byStatus.new) : '—',
      hint: 'Waiting for a first reply',
      icon: Inbox,
      iconClass: 'text-info-ink',
    },
    {
      label: 'Open leads',
      value: summary ? String(summary.open) : '—',
      hint: 'New, replied or quoted',
      icon: MessageSquare,
      iconClass: 'text-warning-ink',
    },
    {
      label: 'Replied this week',
      value: summary ? String(summary.repliedThisWeek) : '—',
      hint: 'Rolling 7 days',
      icon: CheckCircle2,
      iconClass: 'text-agency-accent-ink',
    },
    {
      label: 'Conversion rate',
      value: summary ? percent(summary.conversionRate) : '—',
      hint: summary
        ? `${summary.byStatus.won} won of ${summary.total}`
        : 'Won ÷ all leads',
      icon: Trophy,
      iconClass: 'text-accent-ink',
    },
  ];

  const columns: DataTableColumn<AgencyEnquiry>[] = [
    ...(canPlan
      ? [
          {
            id: 'select',
            header: (
              <div className="flex items-center justify-center">
                <Checkbox
                  checked={
                    enquiries.length > 0 &&
                    enquiries.every((e) => selectedIds.has(e.id))
                  }
                  onCheckedChange={(checked: boolean) => {
                    if (checked) {
                      setSelectedIds(new Set(enquiries.map((e) => e.id)));
                    } else {
                      setSelectedIds(new Set());
                    }
                  }}
                  aria-label="Select all enquiries on this page"
                />
              </div>
            ),
            interactive: true,
            mobile: 'hidden' as const,
            headClassName: 'h-10 w-10 px-2 text-center',
            cellClassName: 'w-10 px-2 py-3 text-center',
            cell: (enquiry: AgencyEnquiry) => (
              <div className="flex items-center justify-center">
                <Checkbox
                  checked={selectedIds.has(enquiry.id)}
                  disabled={bulkBusy}
                  onCheckedChange={() => toggleSelect(enquiry.id)}
                  aria-label={`Select enquiry from ${enquiry.contact.name}`}
                />
              </div>
            ),
          },
        ]
      : []),
    {
      id: 'traveller',
      header: 'Traveller',
      mobile: 'primary',
      headClassName: 'h-10 w-[25%] px-3 text-overline font-semibold text-agency-muted',
      cellClassName: 'px-3 py-3',
      cell: (enquiry) => {
        const unread = enquiry.unread.agency;
        return (
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-agency-accent-soft text-xs font-bold text-agency-accent-ink">
              {enquiry.contact.name.trim().slice(0, 1).toUpperCase() || 'L'}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={cn(
                    'truncate text-sm text-agency-ink',
                    unread > 0 ? 'font-semibold' : 'font-medium'
                  )}
                >
                  {enquiry.contact.name}
                </span>
                {unread > 0 ? (
                  <span className="inline-flex h-4 min-w-[1rem] shrink-0 items-center justify-center rounded-full bg-agency-accent px-1 text-xs font-semibold text-agency-accent-foreground">
                    {unread}
                  </span>
                ) : null}
              </div>
              <p className="truncate text-xs text-agency-muted">
                {enquiry.contact.email}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      id: 'trip',
      header: 'Trip or package',
      mobileSpan: 2,
      headClassName: 'h-10 w-[27%] px-3 text-overline font-semibold text-agency-muted',
      cellClassName: 'px-3 py-3',
      cell: (enquiry) => (
        <>
          <p className="truncate text-sm font-medium text-agency-ink">
            {enquiry.package?.title ?? 'Profile enquiry'}
          </p>
          <p className="truncate text-xs text-agency-muted">
            {datesLabel(enquiry)} · {partyLabel(enquiry)}
            {enquiry.budgetBand
              ? ` · ${AGENCY_ENQUIRY_BUDGET_LABELS[enquiry.budgetBand]}`
              : ''}
          </p>
          {enquiry.client ? (
            <p className="mt-0.5 flex items-center gap-1 truncate text-xs font-medium text-agency-accent-ink">
              <BriefcaseBusiness className="h-3 w-3 shrink-0" />
              {enquiry.client.name}
            </p>
          ) : null}
        </>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      interactive: true,
      headClassName:
        'h-10 w-[128px] px-3 text-overline font-semibold text-agency-muted',
      cellClassName: 'px-3 py-3',
      cell: (enquiry) =>
        canPlan ? (
          <Select
            value={enquiry.status}
            onValueChange={(value) =>
              requestStatusChange(enquiry, value as AgencyEnquiryStatus)
            }
            disabled={busy !== null}
          >
            <SelectTrigger
              className={cn(
                'h-8 w-[116px] text-xs font-medium',
                agencyEnquiryStatusBadgeClass(enquiry.status)
              )}
              aria-label={`Status for ${enquiry.contact.name}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AGENCY_ENQUIRY_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {AGENCY_ENQUIRY_STATUS_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <Badge
            variant="outline"
            className={cn('text-xs', agencyEnquiryStatusBadgeClass(enquiry.status))}
          >
            {AGENCY_ENQUIRY_STATUS_LABELS[enquiry.status]}
          </Badge>
        ),
    },
    {
      id: 'owner',
      header: 'Owner',
      interactive: true,
      headClassName:
        'h-10 w-[148px] px-3 text-overline font-semibold text-agency-muted',
      cellClassName: 'px-3 py-3',
      cell: (enquiry) =>
        canAssign ? (
          <Select
            value={enquiry.assignedTo ?? 'unassigned'}
            onValueChange={(value) => assignEnquiry(enquiry, value)}
            disabled={busy !== null}
          >
            <SelectTrigger
              className="h-8 w-[136px] text-xs"
              aria-label={`Owner for ${enquiry.contact.name}`}
            >
              <SelectValue placeholder="Unassigned" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {members.map((member) => (
                <SelectItem key={member.userId} value={member.userId}>
                  {member.userId === myId ? 'You' : member.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <span className="text-xs text-agency-muted">
            {enquiry.assignee
              ? enquiry.assignee.id === myId
                ? 'You'
                : enquiry.assignee.name
              : 'Unclaimed'}
          </span>
        ),
    },
    {
      id: 'proposal',
      header: 'Proposal',
      headClassName:
        'h-10 w-[104px] px-3 text-overline font-semibold text-agency-muted',
      cellClassName: 'whitespace-nowrap px-3 py-3',
      cell: (enquiry) =>
        enquiry.proposals?.lastDeclinedAt ? (
          <Badge
            variant="outline"
            className="gap-1 border-destructive/30 bg-destructive/10 text-xs text-destructive-ink dark:border-destructive/40 dark:bg-destructive/20"
            title={`Traveller declined the proposal on ${formatAgencyDate(
              enquiry.proposals.lastDeclinedAt
            )}`}
          >
            <XCircle className="h-2.5 w-2.5" />
            Declined
          </Badge>
        ) : enquiry.proposals && enquiry.proposals.count > 0 ? (
          <>
            <Badge variant="outline" className="text-xs">
              {enquiry.proposals.count} sent
            </Badge>
            {enquiry.proposals.lastAt ? (
              <p className="mt-0.5 text-xs text-agency-muted">
                {formatAgencyDate(enquiry.proposals.lastAt)}
              </p>
            ) : null}
          </>
        ) : (
          <span className="text-xs text-agency-muted/70">—</span>
        ),
    },
    {
      id: 'activity',
      header: 'Last activity',
      headClassName:
        'h-10 w-[120px] px-3 text-overline font-semibold text-agency-muted',
      cellClassName: 'whitespace-nowrap px-3 py-3',
      cell: (enquiry) => {
        const stamp = enquiry.lastMessageAt || enquiry.createdAt;
        return (
          <>
            <p className="text-xs font-medium text-agency-ink">
              {stamp ? formatAgencyDate(stamp) : '—'}
            </p>
            <p className="text-xs text-agency-muted">
              {enquiry.lastMessageAt
                ? enquiry.lastMessageBy === 'agency'
                  ? 'You replied'
                  : 'Traveller replied'
                : 'New lead'}
            </p>
          </>
        );
      },
    },
    {
      id: 'open',
      header: <span className="sr-only">Open</span>,
      mobile: 'action',
      headClassName: 'h-10 w-11 px-2 text-right',
      cellClassName: 'px-2 py-3 text-right',
      cell: (enquiry) => (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-agency-muted hover:text-agency-ink"
          onClick={() => openEnquiry(enquiry)}
          aria-label={`Open the conversation with ${enquiry.contact.name}`}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <AgencyPageHeader
        title="Enquiries"
        description="Every traveller who asked about a trip, and where each conversation stands. Open a row to reply, quote it or make it a client trip."
        actions={
          <>
            {liveMode === 'live' ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-full border border-agency-accent/30 bg-agency-accent-soft px-2.5 py-1 text-xs font-medium text-agency-accent-ink"
                title="New leads and replies appear here as they arrive"
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-agency-accent" />
                Live
              </span>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReloadKey((key) => key + 1)}
              disabled={loading || summaryLoading}
            >
              {loading || summaryLoading ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              )}
              Refresh
            </Button>
          </>
        }
      />

      <section
        aria-label="Enquiry summary"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-agency-line bg-agency-line sm:grid-cols-4"
      >
        {summaryCards.map(({ label, value, hint, icon: Icon, iconClass }) => (
          <div key={label} className="bg-agency-panel px-4 py-3.5">
            <p className="flex items-center gap-1.5 text-overline font-medium text-agency-muted">
              <Icon className={cn('h-3.5 w-3.5', iconClass)} />
              {label}
            </p>
            <p className="mt-1.5 text-2xl font-semibold leading-none tabular-nums text-agency-ink">
              {value}
            </p>
            <p className="mt-1 text-xs text-agency-muted">{hint}</p>
          </div>
        ))}
      </section>

      <section
        aria-label="Enquiry inbox"
        className="overflow-hidden rounded-2xl border border-agency-line bg-agency-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agency-line px-3 py-2.5">
          <AgencySegmented
            ariaLabel="Filter enquiries"
            value={filter}
            onChange={changeFilter}
            options={[...FILTERS.map((option) => ({
              ...option,
              count:
                option.value === 'all'
                  ? summary?.total ?? total
                  : summary?.byStatus[option.value],
            })), ...(canAssign ? [{ value: 'trip-access' as const, label: 'Trip access to grant' }] : [])]}
          />
          <p className="text-xs tabular-nums text-agency-muted">
            {total} {total === 1 ? 'lead' : 'leads'}
          </p>
        </div>

        <div className="flex flex-col gap-2 border-b border-agency-line px-3 py-2.5 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-agency-muted" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by traveller, email, package or client…"
              aria-label="Search enquiries"
              className="h-8 rounded-lg border-agency-line pl-8 pr-7 text-xs"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-agency-muted hover:text-agency-ink"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={owner} onValueChange={(val) => changeOwner(val as 'all' | 'me' | 'unassigned')}>
              <SelectTrigger className="h-8 w-[130px] rounded-lg border-agency-line text-xs" aria-label="Filter by owner">
                <SelectValue placeholder="All owners" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All owners</SelectItem>
                <SelectItem value="me">Assigned to me</SelectItem>
                <SelectItem value="unassigned">Unassigned</SelectItem>
              </SelectContent>
            </Select>

            <Select value={sort} onValueChange={(val) => changeSort(val as 'newest' | 'activity' | 'oldest')}>
              <SelectTrigger className="h-8 w-[130px] rounded-lg border-agency-line text-xs" aria-label="Sort enquiries">
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="newest">Newest first</SelectItem>
                <SelectItem value="activity">Last activity</SelectItem>
                <SelectItem value="oldest">Oldest first</SelectItem>
              </SelectContent>
            </Select>

            {hasActiveFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetTriageFilters}
                className="h-8 px-2 text-xs text-agency-muted hover:text-agency-ink"
              >
                Reset
              </Button>
            ) : null}
          </div>
        </div>

        {canPlan && selectedIds.size > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-agency-accent/30 bg-agency-accent-soft/70 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-agency-accent-ink">
              <span>{selectedIds.size} selected</span>
              <button
                type="button"
                onClick={selectAll}
                className="underline underline-offset-2 hover:text-agency-ink"
              >
                Select all {enquiries.length} on page
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 rounded-lg border-agency-line bg-agency-panel px-2.5 text-xs font-medium"
                disabled={bulkBusy}
                onClick={() => void bulkClaim()}
              >
                {bulkBusy ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
                Claim
              </Button>
              {canAssign ? (
                <Select onValueChange={(val) => void bulkAssign(val === 'unassigned' ? null : val)}>
                  <SelectTrigger className="h-7 w-[124px] rounded-lg border-agency-line bg-agency-panel text-xs" aria-label="Assign selected">
                    <SelectValue placeholder="Assign to…" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.userId} value={m.userId}>
                        {m.userId === myId ? 'You' : m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              <Select onValueChange={(val) => void bulkStatus(val as AgencyEnquiryStatus)}>
                <SelectTrigger className="h-7 w-[116px] rounded-lg border-agency-line bg-agency-panel text-xs" aria-label="Change status for selected">
                  <SelectValue placeholder="Status…" />
                </SelectTrigger>
                <SelectContent>
                  {AGENCY_ENQUIRY_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {AGENCY_ENQUIRY_STATUS_LABELS[st]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs text-agency-muted hover:text-agency-ink"
                disabled={bulkBusy}
                onClick={clearSelection}
              >
                Clear
              </Button>
            </div>
          </div>
        ) : null}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-xs font-medium text-destructive-ink">{error}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Try again
          </Button>
        </div>
      ) : loading ? (
        <div role="status" className="space-y-2 p-3">
          <span className="sr-only">Opening the inbox…</span>
          {Array.from({ length: 5 }).map((_, row) => (
            <div
              key={row}
              aria-hidden="true"
              className="h-20 rounded-xl border border-border/60 skeleton-shimmer"
            />
          ))}
        </div>
      ) : enquiries.length === 0 ? (
        <AgencyEmptyState
          className="m-4"
          icon={Inbox}
          title={accessQueue ? 'No trip access to grant' : filter === 'all' ? 'No enquiries yet' : 'Nothing in this status'}
          body={accessQueue
            ? 'Won enquiries that need a new or renewed trip invitation will appear here when they match your filters.'
            : 'Publish your directory profile and package cards; the enquiry button on both feeds this inbox. Every submission is rate-limited and consented.'}
          action={
            filter === 'all' ? undefined : (
              <Button
                size="sm"
                variant="outline"
                onClick={() => changeFilter('all')}
              >
                Show all enquiries
              </Button>
            )
          }
        />
      ) : (
        <>
          <DataTable
            rows={enquiries}
            columns={columns}
            getRowKey={(enquiry) => enquiry.id}
            scrollLabel="Enquiries table"
            mobileLabel="Enquiries"
            minWidth="1024px"
            tableClassName="table-fixed"
            stickySurfaceClassName="bg-agency-panel"
            headClassName="sticky top-0 z-10 bg-agency-panel"
            headRowClassName="hover:bg-transparent"
            containerClassName="max-h-[min(34rem,calc(100dvh-24rem))] min-h-[16rem] overflow-y-auto"
            rowClassName={(enquiry) =>
              cn(
                'cursor-pointer transition-colors hover:bg-agency-soft/60',
                selected?.id === enquiry.id &&
                  sheetOpen &&
                  'bg-agency-accent-soft/70 shadow-[inset_3px_0_0_0_hsl(var(--agency-accent))] hover:bg-agency-accent-soft'
              )
            }
            isRowCurrent={(enquiry) => selected?.id === enquiry.id && sheetOpen}
            onRowClick={(enquiry) => openEnquiry(enquiry)}
          />

          <AdminPagination
            page={pageIndex + 1}
            totalPages={totalPages}
            total={total}
            noun="lead"
            loading={loading}
            onChange={(page) => changePage(page - 1)}
            className="border-agency-line"
          />
        </>
      )}
      </section>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full overflow-y-auto p-0 sm:max-w-xl"
        >
          {selected ? (
            <>
              <SheetHeader className="sr-only">
                <SheetTitle>Enquiry from {selected.contact.name}</SheetTitle>
                <SheetDescription>
                  Conversation, contact details and lead actions.
                </SheetDescription>
              </SheetHeader>
              <div className="p-5 sm:p-6">
                <EnquiryDetail
                  enquiry={selected}
                  myId={myId}
                  canPlan={canPlan}
                  canAssign={canAssign}
                  members={members}
                  detailLoading={detailLoading}
                  detailError={detailError}
                  busy={busy}
                  quoteHref={quoteHref}
                  onChangeStatus={(status) =>
                    requestStatusChange(selected, status)
                  }
                  onClaim={claim}
                  onRelease={release}
                  onAssign={assignTo}
                  onConvert={() => void convert(selected)}
                  onStartTrip={() => void startTrip(selected)}
                  onRetryDelivery={() => void retryDelivery()}
                  onGrantTripAccess={(accessRole) => void grantTripAccess(accessRole)}
                  onSendReply={sendReply}
                />
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <Dialog
        open={Boolean(lostTarget)}
        onOpenChange={(open) => {
          if (!open) setLostTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark this enquiry lost</DialogTitle>
            <DialogDescription>
              A short reason keeps the pipeline honest. It stays inside the
              workspace and can be cleared by reopening the lead.
            </DialogDescription>
          </DialogHeader>
          {lostTarget ? (
            <div className="rounded-xl border border-border/70 bg-muted/40 px-3 py-2.5 text-xs leading-5 text-muted-foreground">
              <span className="font-semibold text-foreground">
                {lostTarget.contact.name}
              </span>
              {lostTarget.package ? <> · {lostTarget.package.title}</> : null}
            </div>
          ) : null}
          <div role="group" aria-label="Common reasons" className="flex flex-wrap gap-1.5">
            {LOST_REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={lostReason === preset}
                onClick={() => setLostReason(preset)}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors coarse:min-h-11 coarse:px-4',
                  lostReason === preset
                    ? 'border-destructive/40 bg-destructive/10 text-destructive'
                    : 'border-border/70 text-muted-foreground hover:text-foreground'
                )}
              >
                {preset}
              </button>
            ))}
          </div>
          <Field
            id="enquiry-lost-reason"
            label="Why is this enquiry lost?"
            hint="Shown on the enquiry timeline. Up to 200 characters."
            required
          >
            {(control) => (
              <Textarea
                {...control}
                name="lostReason"
                value={lostReason}
                onChange={(event) => setLostReason(event.target.value)}
                placeholder="Budget, dates, chose another agency…"
                maxLength={200}
                rows={3}
              />
            )}
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setLostTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={confirmLost}
              disabled={!lostReason.trim() || busy !== null}
            >
              {busy === 'status-lost' ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              Mark lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkLostOpen} onOpenChange={setBulkLostOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              Mark {selectedIds.size} {selectedIds.size === 1 ? 'enquiry' : 'enquiries'} as lost
            </DialogTitle>
            <DialogDescription>
              A short reason keeps the pipeline honest. It is recorded on each selected lead and can be changed later.
            </DialogDescription>
          </DialogHeader>
          <div role="group" aria-label="Common reasons" className="flex flex-wrap gap-1.5">
            {LOST_REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                aria-pressed={bulkLostReason === preset}
                onClick={() => setBulkLostReason(preset)}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors coarse:min-h-11 coarse:px-4',
                  bulkLostReason === preset
                    ? 'border-destructive/40 bg-destructive/10 text-destructive'
                    : 'border-border/70 text-muted-foreground hover:text-foreground'
                )}
              >
                {preset}
              </button>
            ))}
          </div>
          <Field
            id="bulk-enquiry-lost-reason"
            label="Why are these enquiries lost?"
            hint="Recorded on each selected lead. Up to 200 characters."
            required
          >
            {(control) => (
              <Textarea
                {...control}
                name="bulkLostReason"
                value={bulkLostReason}
                onChange={(event) => setBulkLostReason(event.target.value)}
                placeholder="Budget, dates, chose another agency…"
                maxLength={200}
                rows={3}
              />
            )}
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={bulkBusy}
              onClick={() => setBulkLostOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void confirmBulkLost()}
              disabled={!bulkLostReason.trim() || bulkBusy}
            >
              {bulkBusy ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              Mark lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AgencyEnquiries;
