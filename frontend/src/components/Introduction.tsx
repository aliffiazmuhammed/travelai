import { StylePreview } from "@/components/TravelStyle";
import { useTravelStyle } from "@/hooks/useTravelStyle";
import { SafetyActions } from "./FellowshipSafety";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/UserContext";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/services/api";

type Props = {
  id: string;
  invitation?: { handle: string; occupancy: number; capacity: number };
};

export default function Introduction({ id, invitation }: Props) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const restored = location.state?.introduction;
  const [note, setNote] = useState(() => typeof restored === "string" ? restored.slice(0, 280) : "");
  const [editing, setEditing] = useState(typeof restored === "string");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const preferences = useTravelStyle(user?._id, editing);
  const style = preferences.data?.style;
  const state = useQuery({
    queryKey: ["introduction", id, user?._id],
    enabled: !!user,
    queryFn: () => api.getJoinRequestState(id),
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: query => query.state.data?.request?.status === "pending" ? 15000 : false,
    refetchOnWindowFocus: true,
  });
  useEffect(() => {
    if (typeof restored === "string") navigate(location.pathname, { replace: true, state: null });
  }, [restored, navigate, location.pathname]);

  async function submit(withdraw: boolean) {
    if (busy) return;
    if (!user) {
      navigate("/auth", { state: { from: { pathname: location.pathname, state: { introduction: note } } } });
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (withdraw) await api.withdrawJoinRequest(id);
      else await api.requestToJoinTrip(id, note);
      setEditing(false);
      setNote("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update your request.");
    } finally {
      await state.refetch();
      setBusy(false);
    }
  }

  const receipt = state.data?.request;
  if (loading || (user && state.isPending)) return <p role="status">Checking your request…</p>;
  if (!invitation && !receipt) return null;
  if (user && state.isError) return <Button onClick={() => void state.refetch()}>Retry loading your request</Button>;
  const safety = invitation && !state.data?.isOwner && (user
    ? <SafetyActions target={{ kind: "host", id, handle: invitation.handle, label: "@" + invitation.handle }} />
    : <Link className="block text-sm underline" to="/auth" state={{ from: { pathname: location.pathname } }}>Sign in to report or block</Link>);
  if (state.data?.isMember) return (
    <div className="mt-5 space-y-3">
      <p>{state.data?.isOwner ? "You host this fellowship." : "Your introduction was accepted."}</p>
      <Button asChild><Link to={"/fellowships/" + id + "/chat"}>Open group chat</Link></Button>
      {safety}
    </div>
  );
  const full = invitation && invitation.occupancy >= invitation.capacity;
  return <section aria-label="Your introduction" className="mt-5 space-y-4 rounded-2xl border bg-card p-6">
    {receipt && <div role="status" className="space-y-2">
      <h2 className="font-semibold">{{
        pending: "Introduction sent · Waiting for the host",
        withdrawn: "Request withdrawn",
        approved: "You’re no longer in this fellowship",
        declined: receipt.recruitmentClosed ? "Recruitment closed" : "Request declined",
      }[receipt.status]}</h2>
      <p className="whitespace-pre-wrap break-words text-sm">{receipt.message}</p>
    </div>}
    {receipt?.status === "pending" ?
      <Button variant="outline" disabled={busy} onClick={() => void submit(true)}>Withdraw request</Button>
      : !invitation ? null : full ? <p>This fellowship is full.</p>
      : state.data?.joinable === false ? <p>Introductions are paused.</p>
      : !editing ? <Button onClick={() => setEditing(true)}>Introduce yourself</Button>
      : <>
        <label htmlFor="introduction" className="block font-semibold">What draws you to this trip?</label>
        <Textarea id="introduction" maxLength={280} value={note} disabled={busy}
          onChange={event => setNote(event.target.value)} aria-describedby="note-help" />
        <p id="note-help" className="text-sm text-muted-foreground">{note.length}/280 · The host sees your name, photo, public handle, note and any travel details you select for introductions. If reported, moderators can review the note. Leave out contact details.</p>
        {note.trim() && <div className="rounded-xl bg-muted p-4">
          <h3 className="text-sm font-semibold">Preview for @{invitation.handle}</h3>
          {user && <div className="mt-2 space-y-2">
            <p className="text-sm">{user.name || "A traveller"}{user.handle && " · @" + user.handle}</p>
            {preferences.isError ? <Button type="button" variant="outline" onClick={() => void preferences.refetch()}>Retry loading preview</Button>
              : preferences.isPending ? <p role="status">{preferences.isPaused ? "Reconnect to preview." : "Loading preview…"}</p>
              : <StylePreview style={style ?? undefined} selected={style?.introductionFields} fallback="No extra travel details." />}
            <Link className="text-sm underline" target="_blank" rel="noopener noreferrer" to="/profile#travel-style">Edit sharing in a new tab</Link>
          </div>}
          <p className="mt-2 whitespace-pre-wrap break-words">{note.trim()}</p>
        </div>}
        <Button disabled={busy || !note.trim() || (!!user && (preferences.isPending || preferences.isError))} onClick={() => void submit(false)}>
          {busy ? "Sending…" : user ? "Send introduction" : "Sign in to review"}
        </Button>
      </>}
    {error && <p role="alert">{error}</p>}
    {safety}
  </section>;
}
