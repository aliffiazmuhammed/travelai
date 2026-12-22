import { useState, type FormEvent } from "react";
import type { ChatCryptoApi } from "@/hooks/useTripChatCrypto";
import { useDecodedPolls } from "@/hooks/useDecodedPolls";
import { api } from "@/services/api";
import type { Trip, TripPoll } from "@/types/trip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

async function optionDigest(range: string, salt: string) {
  const bytes = new TextEncoder().encode([salt, ...range.split(" to ")].join("|"));
  const digest = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

export function GroupDates({ trip, userId, crypto, polls, failed, refresh }: {
  trip: Trip; userId: string; crypto: ChatCryptoApi; polls?: TripPoll[]; failed: boolean; refresh: () => void;
}) {
  const decoded = useDecodedPolls(polls ?? [], crypto, userId);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canConfirm = trip.role === "owner" || trip.role === "editor";
  const ready = crypto.status === "ready" && !busy && !failed;
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const confirmed = trip.confirmedDatePolls ?? [];

  async function act(task: () => Promise<unknown>) {
    if (!ready) return;
    setBusy(true);
    setError("");
    try { await task(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save. Try again."); }
    finally { setBusy(false); refresh(); }
  }

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void act(async () => {
      const options = [0, 1].map(index => {
        const start = String(data.get("start" + index));
        const end = String(data.get("end" + index));
        if (end < start) throw new Error("Each trip must end on or after its start date.");
        return start + " to " + end;
      });
      if (options[0] === options[1]) throw new Error("Choose two different ranges.");
      const salts = options.map(() => window.crypto.randomUUID());
      const body = await crypto.sealJson({ q: "When can we travel?", o: options, salts });
      if (!body) throw new Error("Could not encrypt the poll. Try again.");
      const hashes = await Promise.all(options.map((value, i) => optionDigest(value, salts[i])));
      await api.createTripPoll(trip._id, body, hashes);
      setEditing(false);
    });
  }

  return <section aria-label="Travel dates" className="space-y-3 rounded-2xl border bg-card p-4">
    <h2 className="font-display text-xl font-semibold" aria-live="polite">
      {confirmed.length ? "Agreed dates: " + trip.startDate?.slice(0, 10) + " to " + trip.endDate?.slice(0, 10)
        : "When can we travel?"}
    </h2>
    <p className="text-sm text-muted-foreground">Votes are advisory. A host or editor confirms dates after voting closes.
      Only the month appears on the invitation.</p>
    {failed ? <Button variant="outline" onClick={refresh}>Retry loading polls</Button>
      : !polls ? <p role="status">Loading date polls...</p> : polls.map(poll => {
        const data = decoded.get(poll._id);
        const done = confirmed.includes(poll._id);
        if (done) return null;
        if (!data?.salts || crypto.status !== "ready") return <p key={poll._id}>Waiting for the group key to read this poll.</p>;
        return <article key={poll._id} className="space-y-2 border-t pt-3">
          <p className="text-sm font-medium">{poll.closedAt ? "Voting closed" : "Date poll"} · {data.total} voted</p>
          {data.options.map((option, index) => {
            const salt = data.salts?.[index];
            const [start, end] = option.split(" to ");
            return <div key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-sm">
              <span className="min-w-0 break-words">{option} · {data.counts[index]} votes</span>
              {!poll.closedAt && trip.role !== "viewer" && <Button size="sm" variant="outline" disabled={!ready}
                aria-pressed={data.myChoice === index} aria-label={"Vote for " + option} onClick={() => void act(async () => {
                  const choice = await crypto.sealJson(index);
                  if (!choice) throw new Error("Could not encrypt your vote.");
                  await api.voteTripPoll(trip._id, poll._id, choice, true);
                })}>{data.myChoice === index ? "Your vote" : "Vote"}</Button>}
              {poll.closedAt && canConfirm && salt && !!data.counts[index] && <Button size="sm"
                disabled={!ready || !trip.rev || start < tomorrow} aria-label={"Confirm " + option}
                onClick={() => {
                  if (window.confirm("Set group dates to " + option + "? This updates the invitation month and may shorten recruitment.")) {
                    void act(() => api.confirmGroupDates(trip._id, poll._id, { start, end, salt, baseRev: trip.rev! }));
                  }
                }}>Confirm dates</Button>}
            </div>;
          })}
          {!poll.closedAt && (poll.isYou || trip.role === "owner") &&
            <Button variant="outline" disabled={!ready} onClick={() => void act(() => api.closeTripPoll(trip._id, poll._id, true))}>Close voting</Button>}
        </article>;
      })}
    {trip.role !== "viewer" && !editing && <Button variant="outline" disabled={!ready} onClick={() => setEditing(true)}>Propose dates</Button>}
    {editing && <form onSubmit={propose} className="space-y-3">
      {[0, 1].map(index => <fieldset key={index} className="grid min-w-0 gap-2 sm:grid-cols-2">
        <legend className="mb-1 font-medium">Option {index + 1}</legend>
        <label>Start<Input required type="date" min={tomorrow} name={"start" + index} /></label>
        <label>End<Input required type="date" min={tomorrow} name={"end" + index} /></label>
      </fieldset>)}
      <Button disabled={!ready}>Start date poll</Button>
      <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
