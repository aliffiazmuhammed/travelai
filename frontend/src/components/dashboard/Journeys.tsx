import { journeyOverview } from "@/lib/journeyOverview";
import Trail from "@/components/Trail";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { api } from "@/services/api";
import type { Trip } from "@/types/trip";

const monthLabel = new Intl.DateTimeFormat("en", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const tabs = {
  all: "Current journeys",
  hosting: "Hosting",
  sent: "Sent introductions",
  joined: "Joined",
  plans: "Private plans",
  past: "Past trips",
  messages: "Messages",
};
const outcomes = {
  pending: "Waiting for a reply",
  approved: "Accepted",
  declined: "Declined",
  withdrawn: "Withdrawn",
};
const refresh = {
  gcTime: 0,
  retry: false,
  refetchInterval: 20000,
  refetchOnWindowFocus: "always" as const,
};

function Pager({
  page,
  more,
  change,
}: {
  page: number;
  more: boolean;
  change: (n: number) => void;
}) {
  if (!more && page === 1) return null;
  return (
    <div className="flex items-center gap-3">
      <Button
        variant="outline"
        disabled={page === 1}
        onClick={() => change(page - 1)}
      >
        Previous
      </Button>
      Page {page}
      <Button
        variant="outline"
        disabled={!more}
        onClick={() => change(page + 1)}
      >
        Next
      </Button>
    </div>
  );
}

function Sent({ userId, trips }: { userId: string; trips: Trip[] }) {
  const [page, change] = useState(1);
  const query = useQuery({
    queryKey: ["sent-introductions", userId, page],
    queryFn: () => api.sentIntroductions(page),
    ...refresh,
  });
  if (query.isPaused || query.isError)
    return (
      <p role="alert">
        Could not refresh introductions.{" "}
        <Button variant="link" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </p>
    );
  if (query.isPending) return <p role="status">Loading introductions...</p>;
  return (
    <>
      {!query.data.items.length && (
        <p>
          No introductions here.{" "}
          <Link className="underline" to="/fellowships">
            Find a fellowship
          </Link>
        </p>
      )}
      {query.data.items.map(({ tripId, request, isMember }) => {
        const member =
          isMember &&
          trips.find(
            (t) => t._id === tripId && (t.isIdeaDraft || t.fellowship),
          );
        return (
          <article
            key={tripId}
            className="space-y-2 rounded-xl border bg-card p-5"
          >
            <h2 className="font-semibold">
              {(member && member.title) ||
                "Introduction sent " +
                  new Date(request.createdAt).toLocaleDateString()}
            </h2>
            <p className="break-words text-muted-foreground">
              {request.message}
            </p>
            <p>
              {request.recruitmentClosed
                ? "Recruitment closed"
                : outcomes[request.status]}
            </p>
            <Link
              className="inline-block font-medium text-primary underline"
              to={"/fellowships/" + tripId + (member ? "/chat" : "")}
            >
              {member ? "Open group chat" : "View request"}
            </Link>
          </article>
        );
      })}
      <Pager page={page} more={query.data.hasMore} change={change} />
    </>
  );
}

function Thread({ trip, userId }: { trip: Trip; userId: string }) {
  const state = useQuery({
    queryKey: ["group-unread", userId, trip._id],
    queryFn: () => api.getTripReadState(trip._id, true),
    ...refresh,
  });
  return (
    <Link
      to={"/fellowships/" + trip._id + "/chat"}
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-5 hover:border-primary"
    >
      <span className="min-w-0 break-words font-semibold">{trip.title}</span>
      <span className="text-sm text-primary">
        {state.isError || state.isPaused
          ? "Unread count unavailable"
          : state.isPending
            ? "Checking messages..."
            : state.data.unread
              ? state.data.unread + " unread"
              : "Up to date"}
      </span>
    </Link>
  );
}

function Messages({ trips, userId }: { trips: Trip[]; userId: string }) {
  const [page, change] = useState(1);
  const groups = trips.filter(
    (t) =>
      t.fellowship &&
      (t.recruitment || (t.members?.length ?? 0) > 1 || t.role !== "owner"),
  );
  if (!groups.length)
    return (
      <p>
        Your group chats will appear here when you start or join a fellowship.
      </p>
    );
  return (
    <>
      {groups.slice((page - 1) * 10, page * 10).map((t) => (
        <Thread key={t._id} trip={t} userId={userId} />
      ))}
      <Pager page={page} more={groups.length > page * 10} change={change} />
    </>
  );
}
export function Journeys({
  trips,
  userId,
  open,
  children,
  canStart,
}: {
  trips: Trip[];
  userId?: string;
  open: (trip: Trip, queue: boolean) => void;
  children: React.ReactNode;
  canStart: boolean;
}) {
  const [params, setParams] = useSearchParams();
  if (!userId) return <>{children}</>;
  const requested = params.get("journey") ?? "";
  if (requested === "manage")
    return (
      <>
        <Link
          className="mx-auto block max-w-6xl py-4 text-sm font-semibold text-primary underline"
          to="/dashboard"
        >
          Back to My journeys
        </Link>
        {children}
      </>
    );
  const tab = (
    Object.prototype.hasOwnProperty.call(tabs, requested) ? requested : "all"
  ) as keyof typeof tabs;
  const personal = trips.filter((t) => t.workspace !== "agency");
  const today = new Date().toISOString().slice(0, 10);
  const visible = personal
    .map((t) => journeyOverview(t, today))
    .filter((row) =>
      tab === "all" ? row.category !== "past" : tab === row.category,
    )
    .sort((a, b) => a.priority - b.priority);
  const inbox = tab === "sent" || tab === "messages";
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="partner-banner">
        <div>
          <p className="partner-kicker">Your travel space</p>
          <h1>
            My <em>journeys</em>
          </h1>
        </div>
        <Trail compact />
      </div>
      <nav
        aria-label="My journeys"
        className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b pb-4 text-sm font-semibold"
      >
        <select
          aria-label="Show journeys"
          className="h-11 rounded-full border bg-card px-4"
          value={tab}
          onChange={(e) =>
            setParams(
              e.target.value === "all" ? {} : { journey: e.target.value },
            )
          }
        >
          {Object.entries(tabs).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {tab !== "sent" && (
          <Link
            className="py-3 text-primary hover:underline"
            to="/dashboard?journey=sent"
          >
            Sent introductions
          </Link>
        )}
        <Link
          className="py-3 text-primary hover:underline"
          to="/dashboard?journey=manage"
        >
          Manage trips
        </Link>
        {canStart && !inbox && (
          <Button className="rounded-full sm:ml-auto" asChild>
            <Link to="/fellowships/new">Start a fellowship</Link>
          </Button>
        )}
      </nav>
      {tab === "sent" ? (
        <Sent trips={personal} userId={userId} />
      ) : tab === "messages" ? (
        <Messages trips={personal} userId={userId} />
      ) : visible.length ? (
        <ul className="space-y-3">
          {visible.map(({ trip, category, title, action, queue, chat }) => {
            const detail = [
              category === "plans" ? "Private" : tabs[category],
              trip.fellowship?.destination,
              trip.fellowship?.month
                ? monthLabel.format(
                    new Date(trip.fellowship.month + "-01T00:00:00Z"),
                  )
                : trip.startDate?.slice(0, 10),
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={trip._id}
                className="flex flex-col gap-3 rounded-2xl border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
              >
                <button
                  className="min-w-0 flex-1 break-words text-left group"
                  onClick={() => open(trip, false)}
                >
                  <span className="block text-sm text-muted-foreground">
                    {detail}
                  </span>
                  <span className="mt-1 block font-display text-2xl group-hover:underline">
                    {title}
                  </span>
                </button>
                {chat ? (
                  <Button asChild variant="outline" className="rounded-full">
                    <Link
                      aria-label={action + " for " + title}
                      to={"/fellowships/" + trip._id + "/chat"}
                    >
                      {action}
                    </Link>
                  </Button>
                ) : (
                  <Button
                    variant={queue ? "default" : "outline"}
                    aria-label={action + " for " + title}
                    className="rounded-full"
                    onClick={() => open(trip, queue)}
                  >
                    {action}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div
          role="status"
          className="space-y-4 rounded-2xl border border-dashed p-8 text-center"
        >
          <p>
            {tab === "past"
              ? "Your past trips will appear here."
              : tab === "plans"
                ? "No private plans yet."
                : tab === "hosting"
                  ? "You aren’t hosting a group yet."
                  : tab === "joined"
                    ? "You haven’t joined a group yet."
                    : "No current journeys yet."}
          </p>
          {tab !== "past" && (
            <Button asChild variant="outline">
              <Link to={tab === "plans" ? "/plan" : "/fellowships"}>
                {tab === "plans" ? "Plan a trip" : "Find a fellowship"}
              </Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
