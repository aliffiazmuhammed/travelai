import { groupDecisions, travelRange } from "@/lib/groupDecisions";
import { PollComposer } from "@/components/dashboard/Polls";
import { useState, type FormEvent } from "react";
import type { ChatCryptoApi } from "@/hooks/useTripChatCrypto";
import { useDecodedPolls } from "@/hooks/useDecodedPolls";
import { api } from "@/services/api";
import type { Trip, TripPoll } from "@/types/trip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type PendingDates = {
  pollId: string;
  option: string;
  start: string;
  end: string;
  salt: string;
};

async function optionDigest(range: string, salt: string) {
  const bytes = new TextEncoder().encode(
    [salt, ...range.split(" to ")].join("|"),
  );
  const digest = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export function GroupDates({
  trip,
  userId,
  crypto,
  polls,
  failed,
  refresh,
}: {
  trip: Trip;
  userId: string;
  crypto: ChatCryptoApi;
  polls?: TripPoll[];
  failed: boolean;
  refresh: () => void;
}) {
  const decoded = useDecodedPolls(polls ?? [], crypto, userId);
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingDates, setPendingDates] = useState<PendingDates | null>(null);
  const canConfirm = trip.role === "owner" || trip.role === "editor";
  const ready = crypto.status === "ready" && !busy && !failed;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const confirmed = trip.confirmedDatePolls ?? [];

  async function act(task: () => Promise<unknown>) {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save. Try again.");
    } finally {
      setBusy(false);
      refresh();
    }
  }

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void act(async () => {
      const options = [0, 1].map((index) => {
        const start = String(data.get("start" + index));
        const end = String(data.get("end" + index));
        if (end < start)
          throw new Error("Each trip must end on or after its start date.");
        return start + " to " + end;
      });
      if (options[0] === options[1])
        throw new Error("Choose two different ranges.");
      const salts = options.map(() => window.crypto.randomUUID());
      const body = await crypto.sealJson({
        q: "When can we travel?",
        o: options,
        salts,
      });
      if (!body) throw new Error("Could not encrypt the poll. Try again.");
      const hashes = await Promise.all(
        options.map((value, i) => optionDigest(value, salts[i])),
      );
      await api.createTripPoll(trip._id, body, hashes);
      setEditing(false);
    });
  }

  const { ordered, pending, open } = groupDecisions(
    polls ?? [],
    confirmed,
    userId,
    trip.role !== "viewer",
  );
  return (
    <details className="rounded-2xl border bg-card p-4">
      <summary className="cursor-pointer font-semibold">
        Group decisions
        <span
          aria-live="polite"
          className="mt-1 block text-sm font-medium text-primary"
        >
          {failed
            ? "Polls unavailable"
            : !polls
              ? "Loading polls…"
              : pending
                ? pending + " awaiting your vote"
                : open
                  ? open + " open"
                  : "Dates and polls"}
        </span>
        {!!confirmed.length && trip.startDate && trip.endDate && (
          <span className="block text-sm font-normal">
            Agreed ·{" "}
            {travelRange(
              trip.startDate.slice(0, 10) + " to " + trip.endDate.slice(0, 10),
            )}
          </span>
        )}
      </summary>
      <div className="mt-4 space-y-4">
        <p className="text-sm text-muted-foreground">
          A host or editor confirms dates after voting closes. Only the month
          appears on the invitation.
        </p>
        {failed ? (
          <Button variant="outline" onClick={refresh}>
            Retry loading polls
          </Button>
        ) : !polls ? null : (
          ordered.map((poll) => {
            const data = decoded.get(poll._id);
            if (crypto.status !== "ready" || !data)
              return (
                <p key={poll._id}>Waiting for secure chat to open this poll.</p>
              );
            if (!data.options.length)
              return <p key={poll._id}>This device can’t read this poll.</p>;
            return (
              <article key={poll._id} className="space-y-2 border-t pt-3">
                <h3 className="break-words font-semibold">
                  {data.question || "Group poll"}
                </h3>
                <p className="text-sm text-muted-foreground">
                  {poll.closedAt
                    ? "Voting closed"
                    : data.myChoice !== null
                      ? "Vote recorded"
                      : "Voting open"}{" "}
                  · {data.total} voted
                </p>
                {data.options.map((option, index) => {
                  const salt = data.salts?.[index];
                  const [start, end] = option.split(" to ");
                  return (
                    <div
                      key={index}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm"
                    >
                      <span className="min-w-0 break-words">
                        {salt ? travelRange(option) : option} ·{" "}
                        {data.counts[index]}{" "}
                        {data.counts[index] === 1 ? "vote" : "votes"}
                      </span>
                      {!poll.closedAt && trip.role !== "viewer" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={!ready}
                          aria-pressed={data.myChoice === index}
                          aria-label={"Vote for " + option}
                          onClick={() =>
                            void act(async () => {
                              const choice = await crypto.sealJson(index);
                              if (!choice)
                                throw new Error("Could not encrypt your vote.");
                              await api.voteTripPoll(
                                trip._id,
                                poll._id,
                                choice,
                                true,
                              );
                            })
                          }
                        >
                          {data.myChoice === index ? "Your vote" : "Vote"}
                        </Button>
                      )}
                      {poll.closedAt &&
                        canConfirm &&
                        salt &&
                        !!data.counts[index] && (
                          <Button
                            size="sm"
                            disabled={!ready || !trip.rev || start < tomorrow}
                            aria-label={"Confirm " + option}
                            onClick={() =>
                              setPendingDates({
                                pollId: poll._id,
                                option,
                                start,
                                end,
                                salt,
                              })
                            }
                          >
                            Confirm dates
                          </Button>
                        )}
                    </div>
                  );
                })}
                {!poll.closedAt &&
                  (poll.createdBy === userId || trip.role === "owner") &&
                  trip.role !== "viewer" && (
                    <Button
                      variant="outline"
                      disabled={!ready}
                      onClick={() =>
                        void act(() =>
                          api.closeTripPoll(trip._id, poll._id, true),
                        )
                      }
                    >
                      Close voting
                    </Button>
                  )}
              </article>
            );
          })
        )}
        {trip.role !== "viewer" && !editing && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!ready}
              onClick={() => {
                setError("");
                setEditing(true);
              }}
            >
              Propose dates
            </Button>
            {!trip.isIdeaDraft && (
              <Button
                disabled={!ready}
                onClick={() => {
                  setError("");
                  setComposing(true);
                }}
              >
                Ask the group
              </Button>
            )}
          </div>
        )}
        {composing && (
          <PollComposer
            open
            busy={busy}
            error={error}
            onOpenChange={(value) => {
              if (!busy) {
                setError("");
                setComposing(value);
              }
            }}
            onSubmit={(q, o) =>
              void act(async () => {
                const body = await crypto.sealJson({ q, o });
                if (!body)
                  throw new Error("Could not encrypt the poll. Try again.");
                await api.createTripPoll(trip._id, body);
                setComposing(false);
              })
            }
          />
        )}
        {editing && (
          <form onSubmit={propose} className="space-y-3">
            {[0, 1].map((index) => (
              <fieldset
                key={index}
                className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-1"
              >
                <legend className="mb-1 font-medium">Option {index + 1}</legend>
                <label>
                  Start
                  <Input
                    required
                    type="date"
                    min={tomorrow}
                    name={"start" + index}
                  />
                </label>
                <label>
                  End
                  <Input
                    required
                    type="date"
                    min={tomorrow}
                    name={"end" + index}
                  />
                </label>
              </fieldset>
            ))}
            <Button disabled={!ready}>Start date poll</Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </form>
        )}
        {error && !composing && <p role="alert">{error}</p>}
      </div>
      <AlertDialog
        open={!!pendingDates}
        onOpenChange={(value) => {
          if (!value) setPendingDates(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm these dates for everyone?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDates && (
                <>
                  The group’s dates become{" "}
                  <span className="font-medium text-foreground">
                    {travelRange(pendingDates.option)}
                  </span>
                  . This updates the invitation month and may shorten
                  recruitment.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction
              disabled={!ready || !trip.rev}
              onClick={() => {
                const chosen = pendingDates;
                const baseRev = trip.rev;
                setPendingDates(null);
                if (!chosen || !baseRev) return;
                void act(() =>
                  api.confirmGroupDates(trip._id, chosen.pollId, {
                    start: chosen.start,
                    end: chosen.end,
                    salt: chosen.salt,
                    baseRev,
                  }),
                );
              }}
            >
              Confirm dates
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </details>
  );
}
