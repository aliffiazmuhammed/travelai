import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, LockKeyhole, Send } from "lucide-react";
import { GroupDates } from "@/components/GroupDates";
import { GroupSafety } from "@/components/FellowshipSafety";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/UserContext";
import { useTripChatCrypto } from "@/hooks/useTripChatCrypto";
import { useTripEvents } from "@/hooks/useTripEvents";
import { api } from "@/services/api";
import type { Trip } from "@/types/trip";

export default function FellowshipChat() {
  const { id } = useParams();
  const { user } = useAuth();
  const trip = useQuery({
    queryKey: ["chat-membership", user?._id, id],
    queryFn: () => api.getTrip(id!, true),
    enabled: !!user && !!id,
    retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });
  return <>
    <Navbar />
    <main id="main-content" className="container mx-auto max-w-3xl space-y-5 px-4 pb-12 pt-24">
      <Link to="/dashboard" state={{ ideaId: id }} className="inline-flex items-center gap-2 text-sm font-medium">
        <ArrowLeft className="size-4" aria-hidden="true" /> Back to my trip
      </Link>
      {trip.isPaused && !trip.data ? <p role="status">You’re offline. Reconnect to open the group.</p>
        : trip.isPending ? <p role="status">Checking group access…</p>
        : !user || !trip.data?.fellowship || !trip.data.role || trip.isError ?
          <div role="alert" className="space-y-3"><h1 className="text-2xl">Chat unavailable</h1>
            <p>Only current members can open this conversation. Check your connection or return to My trips.</p>
            <Button variant="outline" onClick={() => void trip.refetch()}>Try again</Button>
          </div>
        : <Conversation key={user._id + id} trip={trip.data} userId={user._id} refresh={() => void trip.refetch()} />}
    </main>
  </>;
}

function Conversation({ trip, userId, refresh }: { trip: Trip; userId: string; refresh: () => void }) {
  const id = trip._id;
  const crypto = useTripChatCrypto(id, userId, true, "personal", undefined, true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(!navigator.onLine);
  const log = useRef<HTMLDivElement>(null);
  const history = useInfiniteQuery({
    queryKey: ["fellowship-messages", userId, id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.getTripComments(id, { idea: true, before: pageParam }),
    getNextPageParam: page => page.nextCursor || undefined,
    retry: false, gcTime: 0, staleTime: 0, refetchInterval: 15000, refetchOnWindowFocus: true,
  });
  const { refetch } = history;
  const { retry, syncRows, status } = crypto;
  const polls = useQuery({
    queryKey: ["group-dates", id, userId], queryFn: () => api.getTripPolls(id, true),
    gcTime: 0, retry: false, refetchInterval: 30000,
  });
  useTripEvents(id, { idea: true, onTripUpdated: refresh, onPollEvent: () => void polls.refetch(), onCommentEvent: () => void refetch() });
  useEffect(() => {
    const reconnect = () => { setOffline(false); retry(); void refetch(); };
    const disconnect = () => setOffline(true);
    window.addEventListener("online", reconnect);
    window.addEventListener("offline", disconnect);
    return () => {
      window.removeEventListener("online", reconnect);
      window.removeEventListener("offline", disconnect);
    };
  }, [retry, refetch]);
  useEffect(() => {
    for (const page of history.data?.pages ?? []) syncRows(page.comments);
  }, [history.data, status, syncRows]);
  const latest = history.data?.pages[0]?.comments[0]?._id;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    if (latest && !document.hidden) void api.markTripRead(id, true).catch(() => undefined);
  }, [latest, id]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || sending || status !== "ready" || offline) return;
    setSending(true);
    setError("");
    try {
      const payload = await crypto.encryptOutgoing(text.trim());
      if (!payload.e2ee) throw new Error("Encryption is unavailable. Your message was not sent.");
      const { comment } = await api.addTripComment(id, payload, true);
      crypto.rememberPlaintext(comment._id, text.trim());
      setText("");
      await refetch();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send your message. Please retry.");
    } finally {
      setSending(false);
    }
  }

  const rows = history.data?.pages.flatMap(page => page.comments).reverse() ?? [];
  return <>
    <header className="partner-card space-y-2 rounded-3xl border bg-card p-5">
      <p className="text-sm font-medium text-primary">Your fellowship · {trip.fellowship?.destination}</p>
      <h1 className="break-words font-display text-3xl font-semibold">{trip.title}</h1>
      <p className="text-sm text-muted-foreground">Only members can open this chat. New members may read earlier messages shared with the current key. Introductions are never posted to the group.</p>
      <GroupSafety id={id} userId={userId} />
      <div className="flex flex-wrap gap-2 pt-1">
        {!trip.cancelledAt && trip.status !== "completed" && (trip.role === "owner" || trip.role === "editor") ? (
          <Button asChild size="sm" variant="outline">
            <Link to={`/fellowships/${id}/plan`}>
              {trip.isIdeaDraft ? "Create manual itinerary" : "Edit plan details"}
            </Link>
          </Button>
        ) : null}
        {!trip.isIdeaDraft && (
          <Button asChild size="sm" variant="ghost">
            <Link to="/dashboard" state={{ ideaId: id }}>View itinerary</Link>
          </Button>
        )}
      </div>
    </header>
    {!trip.cancelledAt && (trip.status === "draft" || trip.status === "planned") && <GroupDates trip={trip} userId={userId} crypto={crypto} polls={polls.data?.polls}
      failed={polls.isError} refresh={() => { refresh(); void polls.refetch(); }} />}
    <section className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6" aria-label="Group conversation">
      {offline ? <p role="status">You’re offline. Messages will refresh when you reconnect.</p>
        : status === "ready" ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="size-4" aria-hidden="true" />New messages are end-to-end encrypted</p>
        : status === "starting" || status === "bootstrap" ? <p role="status">Setting up secure chat…</p>
        : <div role="status" className="space-y-2 text-sm">
          <p>{status === "keyless" ? "Waiting for the group key. Ask a member who can read the chat to open it. This device will retry automatically."
            : crypto.error || "This device can’t open secure chat yet."}</p>
          <Button variant="outline" onClick={retry}>Retry secure chat</Button>
        </div>}
      {history.isError ? <div role="alert">Couldn’t load the conversation. <Button variant="link" onClick={() => void refetch()}>Retry messages</Button></div>
        : history.isPending ? <p role="status">Loading messages…</p>
        : !rows.length ? <div className="rounded-xl bg-muted p-6 text-center">
          <h2 className="font-display text-xl font-semibold">Say hello to your fellowship</h2>
          <p className="mt-2 text-sm">What are you most excited about? Share one thing you’d like to do together.</p>
        </div> : <div ref={log} role="log" aria-label="Messages" className="max-h-[45vh] space-y-4 overflow-y-auto">
          {history.hasNextPage && <Button variant="ghost" disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>Earlier messages</Button>}
          {rows.map(row => <div key={row._id} className={row.isYou ? "ml-auto w-fit max-w-[85%]" : "w-fit max-w-[85%]"}>
            <p className="mb-1 text-xs text-muted-foreground">{row.isYou ? "You" : row.label} · {new Date(row.createdAt).toLocaleString()}</p>
            <p className={"whitespace-pre-wrap break-words rounded-2xl px-4 py-3 " + (row.isYou ? "bg-primary text-primary-foreground" : "bg-muted")}>
              {row.deletedAt ? "Message removed" : crypto.plaintextOf(row) || "This device can’t decrypt this message yet."}
            </p>
          </div>)}
        </div>}
      {trip.role === "viewer" ? <p>You have read-only access.</p> :
        <form onSubmit={send} className="space-y-3 border-t pt-4">
          <label htmlFor="message" className="text-sm font-medium">Message the group</label>
          <Textarea id="message" value={text} onChange={e => setText(e.target.value)} maxLength={2000} disabled={sending} placeholder="Write a message…" />
          {error && <p role="alert">{error}</p>}
          <Button type="submit" disabled={!text.trim() || sending || offline || history.isError || status !== "ready"}>
            <Send aria-hidden="true" className="mr-2 size-4" />{sending ? "Sending…" : "Send message"}
          </Button>
        </form>}
    </section>
  </>;
}
