import Trail from "@/components/Trail";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/services/api";
import type { Trip } from "@/types/trip";

const tabs = {
  all: "All trips", hosting: "Hosting", sent: "Sent introductions",
  joined: "Joined", plans: "Private plans", past: "Past trips", messages: "Messages",
};
const outcomes = { pending: "Waiting for a reply", approved: "Accepted", declined: "Declined", withdrawn: "Withdrawn" };
const refresh = { gcTime: 0, retry: false, refetchInterval: 20000, refetchOnWindowFocus: "always" as const };

function Pager({ page, more, change }: { page: number; more: boolean; change: (n: number) => void }) {
  if (!more && page === 1) return null;
  return <div className="flex items-center gap-3">
    <Button variant="outline" disabled={page === 1} onClick={() => change(page - 1)}>Previous</Button>
    Page {page}
    <Button variant="outline" disabled={!more} onClick={() => change(page + 1)}>Next</Button>
  </div>;
}

function Sent({ userId, trips }: { userId: string; trips: Trip[] }) {
  const [page, change] = useState(1);
  const query = useQuery({ queryKey: ["sent-introductions", userId, page],
    queryFn: () => api.sentIntroductions(page), ...refresh });
  if (query.isPaused || query.isError) return <p role="alert">Could not refresh introductions. <Button variant="link" onClick={() => void query.refetch()}>Retry</Button></p>;
  if (query.isPending) return <p role="status">Loading introductions...</p>;
  return <>
    {!query.data.items.length && <p>No introductions here. <Link className="underline" to="/fellowships">Find a fellowship</Link></p>}
    {query.data.items.map(({ tripId, request, isMember }) => {
      const member = isMember && trips.find(t => t._id === tripId && (t.isIdeaDraft || t.fellowship));
      return <article key={tripId} className="space-y-2 rounded-xl border bg-card p-5">
        <h2 className="font-semibold">{member && member.title || "Introduction sent " + new Date(request.createdAt).toLocaleDateString()}</h2>
        <p className="break-words text-muted-foreground">{request.message}</p>
        <p>{request.recruitmentClosed ? "Recruitment closed" : outcomes[request.status]}</p>
        <Link className="inline-block font-medium text-primary underline" to={"/fellowships/" + tripId + (member ? "/chat" : "")}>
          {member ? "Open group chat" : "View request"}
        </Link>
      </article>;
    })}
    <Pager page={page} more={query.data.hasMore} change={change} />
  </>;
}

function Thread({ trip, userId }: { trip: Trip; userId: string }) {
  const state = useQuery({ queryKey: ["group-unread", userId, trip._id],
    queryFn: () => api.getTripReadState(trip._id, true), ...refresh });
  return <Link to={"/fellowships/" + trip._id + "/chat"}
    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-5 hover:border-primary">
    <span className="min-w-0 break-words font-semibold">{trip.title}</span>
    <span className="text-sm text-primary">{state.isError || state.isPaused ? "Unread count unavailable"
      : state.isPending ? "Checking messages..." : state.data.unread ? state.data.unread + " unread" : "Up to date"}</span>
  </Link>;
}

function Messages({ trips, userId }: { trips: Trip[]; userId: string }) {
  const [page, change] = useState(1);
  const groups = trips.filter(t => t.fellowship && (t.recruitment || (t.members?.length ?? 0) > 1 || t.role !== "owner"));
  if (!groups.length) return <p>Your group chats will appear here when you start or join a fellowship.</p>;
  return <>
    {groups.slice((page - 1) * 10, page * 10).map(t => <Thread key={t._id} trip={t} userId={userId} />)}
    <Pager page={page} more={groups.length > page * 10} change={change} />
  </>;
}

function primaryJourneyAction(trip: Trip): string {
  if (trip.cancelledAt) return "View cancelled trip";
  if (trip.role === "owner" && trip.pendingJoinRequests) {
    return `Review requests (${trip.pendingJoinRequests})`;
  }
  if (trip.status === "completed") return "Record memories";
  if (trip.status === "ongoing") return "Today's plan";
  if (trip.fellowship && trip.isIdeaDraft) return "Open group chat";
  if (trip.fellowship && !trip.tripDetails?.day_by_day_itinerary?.length) return "Add a plan";
  return "Open journey";
}

function emptyTabHint(tab: keyof typeof tabs): { text: string; to: string; cta: string } | null {
  switch (tab) {
    case "hosting":
      return { text: "You aren't hosting an open fellowship yet.", to: "/fellowships/new", cta: "Start a fellowship" };
    case "joined":
      return { text: "You haven't joined another group yet.", to: "/fellowships", cta: "Find a fellowship" };
    case "plans":
      return { text: "No private plans here yet.", to: "/plan", cta: "Plan a trip" };
    default:
      return null;
  }
}

export function Journeys({ trips, userId, open, children }: {
  trips: Trip[]; userId?: string; open: (trip: Trip, queue: boolean) => void; children: React.ReactNode;
}) {
  const [params] = useSearchParams();
  if (!userId) return <>{children}</>;
  const requested = params.get("journey") ?? "";
  const tab = (Object.prototype.hasOwnProperty.call(tabs, requested) ? requested : "all") as keyof typeof tabs;
  const personal = trips.filter(t => t.workspace !== "agency");
  const today = new Date().toISOString().slice(0, 10);
  const visible = personal.filter(t => {
    const past = t.status === "completed" || (!t.isIdeaDraft && !!t.endDate && t.endDate.slice(0, 10) < today);
    if (past || tab === "past") return past;
    if (t.role && t.role !== "owner") return tab === "joined";
    const hosting = ((t.isIdeaDraft || !!t.fellowship) && !!t.recruitment) || (t.members?.length ?? 0) > 1 || !!t.pendingJoinRequests;
    return tab === (hosting ? "hosting" : "plans");
  });
  const emptyHint = emptyTabHint(tab);
  return <div className="mx-auto max-w-6xl space-y-5">
    <div className="partner-banner"><div><p className="partner-kicker">Your travel space</p><h1>My <em>journeys</em></h1></div><Trail compact /></div>
    <nav aria-label="My journeys" className="flex flex-wrap gap-2">
      {Object.entries(tabs).map(([key, label]) => <Button key={key} asChild variant={key === tab ? "default" : "outline"} size="sm">
        <Link aria-current={key === tab ? "page" : undefined} to={key === "all" ? "/dashboard" : "/dashboard?journey=" + key}>{label}</Link>
      </Button>)}
    </nav>
    {tab === "all" ? children : tab === "sent" ? <Sent trips={personal} userId={userId} />
      : tab === "messages" ? <Messages trips={personal} userId={userId} />
      : visible.length ? visible.map(t => <button key={t._id} type="button" onClick={() => open(t, !!t.pendingJoinRequests)}
        className="flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-5 text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <span className="min-w-0 break-words font-semibold">{t.title || t.tripDetails?.trip_title || "Untitled trip"}</span>
        <span className="text-sm font-medium text-primary">{primaryJourneyAction(t)}</span>
      </button>) : (
        <div role="status" className="space-y-2 rounded-xl border border-dashed bg-card p-6 text-center">
          <p className="text-sm text-muted-foreground">{emptyHint?.text ?? "No trips in this section yet."}</p>
          {emptyHint && <Button asChild variant="outline" size="sm"><Link to={emptyHint.to}>{emptyHint.cta}</Link></Button>}
        </div>
      )}
  </div>;
}
