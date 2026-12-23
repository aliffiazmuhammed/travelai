import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ExternalLink,
  Inbox,
  Loader2,
  Map,
  Sparkles,
  UserPlus,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { AgencyEmptyState } from '@/components/agency/AgencyEmptyState';
import { AgencyPageHeader } from '@/components/agency/AgencyPageHeader';
import { AgencyStatTile } from '@/components/agency/AgencyStatTile';
import { useAgency } from '@/context/AgencyContext';
import { useAgencyAuth } from '@/context/AgencyAuthContext';
import { formatDate } from '@/lib/date';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';
import type { Trip } from '@/types';
import type {
  AgencyEnquirySummaryView,
  AgencyEventOverview,
  AgencyTripOverview,
} from '@/types/agency';

function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function countLabel(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

const TRIP_STATUS_LABELS: Record<NonNullable<Trip['status']>, string> = {
  draft: 'Draft',
  planned: 'Planned',
  ongoing: 'On the road',
  completed: 'Finished',
};

function tripRange(trip: Trip): string {
  const start = trip.startDate ? formatDate(trip.startDate) : null;
  const end = trip.endDate ? formatDate(trip.endDate) : null;
  if (start && end) return `${start} → ${end}`;
  if (start) return `From ${start}`;
  return 'No dates yet';
}

/** A row skeleton that keeps the panel's height steady while data arrives. */
const RowSkeleton: React.FC = () => (
  <div className="flex items-center gap-3 rounded-xl border border-agency-line p-3">
    <Skeleton className="h-9 w-9 rounded-lg" />
    <div className="flex-1 space-y-1.5">
      <Skeleton className="h-3.5 w-1/2" />
      <Skeleton className="h-3 w-1/3" />
    </div>
  </div>
);

/**
 * The agency home. It answers one question — what needs a person today — and
 * stays out of the way otherwise. Milestone notes and feature tours belong in
 * release notes, not on a workspace someone opens every morning.
 */
const AgencyOverview: React.FC = () => {
  const { loading, agencies, activeAgency, activeAgencyId, canManage, eventNeedsAttention } =
    useAgency();
  const { user } = useAgencyAuth();
  const [searchParams] = useSearchParams();
  const justActivated = searchParams.get('welcome') === '1';

  const [summary, setSummary] = useState<AgencyEnquirySummaryView | null>(null);
  const [tripStats, setTripStats] = useState<AgencyTripOverview | null>(null);
  const [eventStats, setEventStats] = useState<AgencyEventOverview | null>(null);
  const [dataLoading, setDataLoading] = useState(true);

  // One summary read replaces three whole-library fetches (C-26). The server
  // counts before it slices, so the KPI is the real number, not "however many
  // rows happened to fit in the page".
  useEffect(() => {
    if (!activeAgencyId) {
      setSummary(null);
      setTripStats(null);
      setEventStats(null);
      setDataLoading(false);
      return;
    }
    let cancelled = false;
    setDataLoading(true);
    void api
      .getAgencyOverview()
      .then((result) => {
        if (cancelled) return;
        setSummary(result.enquiries);
        setTripStats(result.trips);
        setEventStats(result.events);
      })
      .catch(() => {
        // A morning glance failing must not block the workspace: the full pages
        // still work.
      })
      .finally(() => {
        if (!cancelled) setDataLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeAgencyId]);

  const upcomingTrips = tripStats?.next ?? [];
  const upcomingTripCount = tripStats?.upcomingCount ?? 0;
  const tripTotal = tripStats?.total ?? 0;
  const liveEvents = eventStats?.next ?? [];
  const liveEventCount = eventStats?.liveCount ?? 0;
  const eventTotal = eventStats?.total ?? 0;

  if (loading && agencies.length === 0) {
    return (
      <div className="flex items-center gap-2 py-16 text-sm text-agency-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        Loading your workspace...
      </div>
    );
  }

  if (!activeAgency) {
    return (
      <Card className="rounded-2xl border-agency-line shadow-none">
        <CardContent className="space-y-2 p-8 text-center">
          <h1 className="text-xl font-semibold">Workspace unavailable</h1>
          <p className="text-sm text-agency-muted">
            We could not load this agency workspace. Refresh the page, or sign in
            again at the workspace login link.
          </p>
          <Button asChild className="mt-2">
            <Link to="/agency/login">Go to agency sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const newLeads = summary?.byStatus.new ?? 0;
  const openLeads = summary?.open ?? 0;
  const leadsWaiting = summary?.needsAttention ?? 0;
  const firstName = user?.name?.trim().split(' ')[0] ?? null;
  const todayLabel = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const teamReady = activeAgency.memberCount > 1;
  const setupIncomplete = !teamReady || tripTotal === 0 || eventTotal === 0;
  const primaryAction =
    leadsWaiting > 0
      ? {
          to: '/agency/enquiries',
          label: `Answer ${countLabel(leadsWaiting, 'enquiry', 'enquiries')}`,
        }
      : { to: '/agency/trips', label: 'Plan a trip' };

  return (
    <div className="space-y-8">
      <AgencyPageHeader
        title={`${greetingFor(new Date())}${firstName ? `, ${firstName}` : ''}`}
        description={`Here is what ${activeAgency.name} needs today — ${todayLabel}.`}
        actions={
          <>
            <Button asChild>
              <Link to={primaryAction.to}>
                {primaryAction.label}
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/agency/events">
                <CalendarPlus className="mr-2 h-4 w-4" aria-hidden />
                New event
              </Link>
            </Button>
          </>
        }
      />

      {justActivated ? (
        <Card className="rounded-2xl border-agency-accent/40 bg-agency-accent-soft/60 shadow-none">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-agency-ink">
                Your workspace is activated
              </p>
              <p className="text-xs text-agency-muted">
                Preview your public directory profile, confirm your details in Settings, and publish your first trip or event below.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant="outline">
                <Link to={`/agencies/${activeAgency.slug}`}>
                  <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                  Preview profile
                </Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/agency/settings">Edit profile</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <section aria-labelledby="needs-you" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="needs-you" className="text-base font-semibold text-agency-ink">
            Needs you today
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <AgencyStatTile
            icon={Inbox}
            tone="teal"
            to="/agency/enquiries"
            value={summary ? leadsWaiting : undefined}
            label={
              leadsWaiting === 1
                ? 'enquiry needs a reply'
                : 'enquiries need a reply'
            }
            hint={
              summary
                ? leadsWaiting === 0
                  ? 'Inbox is clear — new leads will land here.'
                  : `${newLeads} new · ${openLeads} open in total`
                : 'Counting your inbox…'
            }
          />
          <AgencyStatTile
            icon={CalendarDays}
            tone="sky"
            to="/agency/events"
            value={eventNeedsAttention}
            label={
              eventNeedsAttention === 1
                ? 'traveller waiting on a spot'
                : 'travellers waiting on a spot'
            }
            hint={
              eventNeedsAttention === 0
                ? 'No one is waiting on a decision.'
                : 'Confirm or decline them from the event roster.'
            }
          />
          <AgencyStatTile
            icon={Map}
            tone="violet"
            to="/agency/trips"
            value={upcomingTripCount}
            label={upcomingTripCount === 1 ? 'trip coming up' : 'trips coming up'}
            hint={
              upcomingTrips[0]?.startDate
                ? `Next: ${formatDate(upcomingTrips[0].startDate)}`
                : 'No dates on the calendar yet.'
            }
          />
        </div>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Card className="rounded-2xl border-agency-line shadow-none lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div className="space-y-1">
              <CardTitle className="text-base">Coming up</CardTitle>
              <CardDescription>The next trips on your calendar.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/agency/trips">
                All trips
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {dataLoading ? (
              <>
                <RowSkeleton />
                <RowSkeleton />
              </>
            ) : upcomingTrips.length === 0 ? (
              <AgencyEmptyState
                icon={Map}
                title="Nothing on the calendar"
                body="A trip shows up here once it has dates."
                action={
                  <Button asChild size="sm" variant="outline">
                    <Link to="/agency/trips">Plan a trip</Link>
                  </Button>
                }
              />
            ) : (
              upcomingTrips.map((trip) => (
                <Link
                  key={trip._id}
                  to={`/agency/trips/${trip._id}`}
                  className="flex items-center gap-3 rounded-xl border border-agency-line p-3 outline-none transition-colors hover:border-agency-accent/40 hover:bg-agency-soft/60 focus-visible:ring-2 focus-visible:ring-agency-accent"
                >
                  <span
                    aria-hidden
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent-ink dark:bg-accent/50"
                  >
                    <Map className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-agency-ink">
                      {trip.title?.trim() || 'Untitled trip'}
                    </span>
                    <span className="block truncate text-xs text-agency-muted">
                      {tripRange(trip)}
                    </span>
                  </span>
                  {trip.status ? (
                    <Badge
                      variant="outline"
                      className={cn(
                        'shrink-0 text-xs',
                        trip.status === 'ongoing'
                          ? 'border-success/30 bg-success/10 text-success-ink dark:border-success/40 dark:bg-success/20'
                          : 'text-agency-muted'
                      )}
                    >
                      {TRIP_STATUS_LABELS[trip.status]}
                    </Badge>
                  ) : null}
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-agency-line shadow-none">
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div className="space-y-1">
              <CardTitle className="text-base">Live events</CardTitle>
              <CardDescription>
                {liveEventCount > liveEvents.length
                  ? `${liveEventCount} public events are taking interest.`
                  : 'Public pages taking interest.'}
              </CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/agency/events">
                All events
                <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2">
            {dataLoading ? (
              <>
                <RowSkeleton />
                <RowSkeleton />
              </>
            ) : liveEvents.length === 0 ? (
              <AgencyEmptyState
                icon={Sparkles}
                title="No public events yet"
                body="Publish a camp or group trip and travellers can ask for a spot."
                action={
                  <Button asChild size="sm" variant="outline">
                    <Link to="/agency/events">Create an event</Link>
                  </Button>
                }
              />
            ) : (
              liveEvents.map((event) => (
                <Link
                  key={event.id}
                  to="/agency/events"
                  className="flex items-center gap-3 rounded-xl border border-agency-line p-3 outline-none transition-colors hover:border-agency-accent/40 hover:bg-agency-soft/60 focus-visible:ring-2 focus-visible:ring-agency-accent"
                >
                  <span
                    aria-hidden
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-info/10 text-info-ink dark:bg-info/20"
                  >
                    <CalendarDays className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-agency-ink">
                      {event.title}
                    </span>
                    <span className="block truncate text-xs text-agency-muted">
                      {event.dateLabel}
                    </span>
                  </span>
                  {event.interests.pending > 0 ? (
                    <Badge
                      variant="outline"
                      className="shrink-0 border-agency-accent/30 bg-agency-accent-soft text-xs text-agency-accent-ink"
                    >
                      {countLabel(event.interests.pending, 'waiting', 'waiting')}
                    </Badge>
                  ) : null}
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {canManage && (setupIncomplete || justActivated) ? (
        <Card className="rounded-2xl border-dashed border-agency-line bg-agency-soft/40 shadow-none">
          <CardHeader>
            <CardTitle className="text-base">Finish setting up</CardTitle>
            <CardDescription>
              Preview your public profile, publish your first service, and invite your team.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <SetupRow
              done={false}
              title="Preview your public profile"
              detail="Check how travellers will see your agency name, contact details, and branding before you publish."
              action={
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link to={`/agencies/${activeAgency.slug}`}>
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                      Preview
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <Link to="/agency/settings">Settings</Link>
                  </Button>
                </div>
              }
            />
            <SetupRow
              done={teamReady}
              title="Invite a teammate"
              detail={
                teamReady
                  ? `${activeAgency.memberCount} people share this workspace.`
                  : 'So enquiries do not sit until you are back at your desk.'
              }
              action={
                !teamReady ? (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/agency/team">
                      <UserPlus className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                      Invite
                    </Link>
                  </Button>
                ) : null
              }
            />
            <SetupRow
              done={tripTotal > 0}
              title="Plan your first agency trip"
              detail={
                tripTotal > 0
                  ? `${countLabel(tripTotal, 'trip', 'trips')} in the library.`
                  : 'Itinerary, map, expenses and versions work exactly like your personal trips.'
              }
              action={
                tripTotal === 0 ? (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/agency/trips">
                      <Map className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                      Plan
                    </Link>
                  </Button>
                ) : null
              }
            />
            <SetupRow
              done={eventTotal > 0}
              title="Publish an event"
              detail={
                eventTotal > 0
                  ? `${countLabel(eventTotal, 'event', 'events')} in the library.`
                  : 'A dated camp or group trip with its own public page and roster.'
              }
              action={
                eventTotal === 0 ? (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/agency/events">
                      <Users className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                      Create
                    </Link>
                  </Button>
                ) : null
              }
            />
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
};

const SetupRow: React.FC<{
  done: boolean;
  title: string;
  detail: string;
  action?: React.ReactNode;
}> = ({ done, title, detail, action }) => (
  <div className="flex items-start gap-3 rounded-xl border border-agency-line bg-agency-panel p-3.5">
    <span
      className={cn(
        'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border',
        done
          ? 'border-agency-accent/30 bg-agency-accent text-white'
          : 'border-agency-line text-agency-muted'
      )}
    >
      {done ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> : null}
      <span className="sr-only">{done ? 'Done' : 'Not done yet'}</span>
    </span>
    <div className="min-w-0 flex-1">
      <div className="text-sm font-medium text-agency-ink">{title}</div>
      <p className="mt-0.5 text-xs text-agency-muted">{detail}</p>
    </div>
    {action}
  </div>
);

export default AgencyOverview;
