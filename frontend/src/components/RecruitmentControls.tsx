import { useQueryClient } from "@tanstack/react-query";
import { useInvitationExpired } from "./useInvitationExpired";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/services/api";
import type { Trip } from "@/types/trip";
import { Button } from "@/components/ui/button";
import { handleReturnState, isHandleRequired } from "@/lib/travellerHandle";
import { formatDateTime, formatPace } from "@/lib/format";

export function RecruitmentControls({ trip, enabled, onChange }: {
  trip: Trip;
  enabled: boolean;
  onChange: (patch: Pick<Trip, "recruitment" | "rev">) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsHandle, setNeedsHandle] = useState(false);
  const client = useQueryClient();
  const expired = useInvitationExpired(trip);
  const paused = trip.recruitment === "paused";
  const closed = trip.recruitment === "closed";
  const open = trip.recruitment === "open";
  const idea = trip.fellowship;
  const ended = Boolean(trip.cancelledAt) || trip.status === "ongoing" || trip.status === "completed";
  if (!idea || (!enabled && !open && !paused)) return null;
  if (ended) {
    return <div className="space-y-1 border-y py-4 text-sm">
      <h2 className="font-semibold">{trip.cancelledAt ? "Trip cancelled · recruitment closed" : "Recruitment closed at departure"}</h2>
      <p className="text-muted-foreground">Members, chat history, and expense records remain available.</p>
    </div>;
  }
  const full = (trip.members?.length ?? 1) >= idea.capacity;
  const due = trip.renewalReminderAt && Date.parse(trip.renewalReminderAt) <= Date.now();
  async function change(action: Parameters<typeof api.setRecruitment>[2]) {
    if (!trip.rev || busy) return;
    if (action === "close" && !window.confirm("Close this invitation and end pending requests? Members keep access to the trip.")) return;
    setBusy(true);
    setError("");
    setNeedsHandle(false);
    try {
      onChange(await api.setRecruitment(trip._id, trip.rev, action));
      for (const key of ["host-introductions", "fellowships", "invitation"]) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    } catch (e) {
      setNeedsHandle(isHandleRequired(e));
      setError(e instanceof Error ? e.message : "Could not change publication. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-3 border-y py-4">
    <h2 className="font-semibold" aria-live="polite">
      {closed ? "Invitation closed" : open && expired ? "Invitation expired" : paused ? "Invitation paused"
        : open ? full ? "Group full" : "Open to travellers" : "Ready to invite other travellers?"}
    </h2>
    {open && !expired ? <div className="space-y-1">
      <p>
        {enabled ? <Link className="underline" to={"/fellowships/" + trip._id}>View public invitation</Link>
          : "Recruitment is currently unavailable."}
      </p>
      <p className="text-sm text-muted-foreground">Pause the invitation before editing trip details.</p>
    </div> : <>

      <p className="text-sm">Anyone with the link can see the details above, group count,
        your <Link to="/profile" className="underline">traveller handle</Link> and any preferences below.
        Remove contact details and exact meeting points before publishing.</p>
      <p className="break-words">{[idea.origin, formatPace(idea.pace), idea.interests, idea.languages, idea.flexibleDetails].filter(Boolean).join(" · ")}</p>
    </>}
    {open && !expired && trip.invitationExpiresAt && <p className="text-sm" role="status">
      {due && "Still looking for travellers? Renew before the invitation expires. "}
      Recruitment ends {formatDateTime(trip.invitationExpiresAt)}.
    </p>}
    {paused && <p className="text-sm">Publishing again closes pending introductions.</p>}
    <fieldset disabled={busy || !trip.rev} className="flex flex-wrap gap-2">
      {enabled && (!open || expired) && <Button onClick={() => change("open")}>
        {closed || (expired && open) ? "Reopen invitation" : "Publish invitation"}
      </Button>}
      {enabled && open && !expired && !idea.month && <Button onClick={() => change("renew")}>Renew invitation</Button>}
      {open && <Button variant="outline" onClick={() => change("pause")}>Pause invitation</Button>}
      {(open || paused) && <Button variant="outline" onClick={() => change("close")}>Close invitation</Button>}
    </fieldset>
    {error && <p role="alert">{error}{needsHandle && <> <Link className="underline" to="/profile"
      state={handleReturnState(trip._id)}>Choose your handle</Link></>}</p>}
  </div>;
}
