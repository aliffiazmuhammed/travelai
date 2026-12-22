import { StylePreview } from "@/components/TravelStyle";
import { useInvitationExpired } from "./useInvitationExpired";
import { SafetyActions } from "./FellowshipSafety";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarSrc, initialsFor } from "@/lib/avatar";
import { api } from "@/services/api";
import type { Trip } from "@/types/trip";

export function IntroductionQueue({ trip, enabled, onDecision }: {
  trip: Trip;
  enabled: boolean;
  onDecision: () => Promise<void>;
}) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const expired = useInvitationExpired(trip);
  const queue = useQuery({
    queryKey: ["host-introductions", trip._id, trip.recruitment, expired],
    queryFn: () => api.getJoinRequests(trip._id, true),
    retry: false, gcTime: 0, staleTime: 0, refetchInterval: 30000, refetchOnWindowFocus: true,
  });
  const count = trip.members?.length ?? 1;
  const capacity = trip.fellowship!.capacity;
  const open = !expired && enabled && trip.recruitment === "open";

  async function decide(id: string, accept: boolean) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      if (accept) await api.approveJoinRequest(trip._id, id, true);
      else await api.declineJoinRequest(trip._id, id, true);
      setNotice(accept ? "Accepted as a commenter." : "Introduction declined.");
      void client.invalidateQueries({ queryKey: ["fellowships"] });
      void client.invalidateQueries({ queryKey: ["invitation", trip._id] });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not save this decision.");
    } finally {
      await Promise.all([queue.refetch(), onDecision()]).catch(() => setNotice("Reopen this idea to check the latest group size."));
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-xl bg-muted/40 p-4" aria-label="Introductions">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-xl font-semibold">Introductions</h2>
      <span className="text-sm">{count} of {capacity} travellers</span>
    </div>
    {notice && <p role="status">{notice}</p>}
    {queue.isError ? <Button variant="outline" onClick={() => void queue.refetch()}>Retry loading introductions</Button>
      : queue.isPending ? <p role="status">Loading introductions…</p>
      : !queue.data.requests.length ? <p className="text-sm text-muted-foreground">No introductions waiting for review.</p>
      : <>
        <p className="text-sm text-muted-foreground">{!open ? trip.recruitment === "paused" && !expired ? "Publishing again closes old requests." : "Recruitment is unavailable."
          : count >= capacity ? "The group is full." : "Accepted travellers can comment. They can’t edit the plan."}</p>
        {queue.data.requests.map(({ _id, requester, message }) => {
          const name = requester?.label || "Traveller";
          return <article key={_id} className="space-y-3 rounded-xl border bg-card p-4">
            <div className="flex items-center gap-3">
              <Avatar>
                {requester?.avatarUrl && <AvatarImage src={avatarSrc(requester.avatarUrl)} alt="" />}
                <AvatarFallback>{initialsFor(name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 break-words">
                <h3 className="font-semibold">{name}</h3>
                {requester?.handle && <Link className="text-sm underline" to={"/travelers/" + encodeURIComponent(requester.handle)}>@{requester.handle}</Link>}
              </div>
            </div>
            <StylePreview style={requester?.travelStyle} />
            <p className="whitespace-pre-wrap break-words">{message}</p>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || !open || count >= capacity} onClick={() => void decide(_id, true)}>Accept</Button>
              <Button variant="outline" disabled={busy} onClick={() => void decide(_id, false)}>Decline</Button>
            </div>
            {requester && <SafetyActions target={{ kind: "request", tripId: trip._id, requestId: _id, id: requester.id, label: name }} />}
          </article>;
        })}
      </>}
  </section>;
}
