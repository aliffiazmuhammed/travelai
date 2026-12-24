import { useEffect, useRef, useState, type FormEvent } from "react";
import { JourneyIllustration } from "@/components/fellowship/JourneyEmpty";
import { WorkspaceHeader } from "@/components/fellowship/WorkspaceHeader";
import { useParams } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { LockKeyhole, Send } from "lucide-react";
import { GroupDates } from "@/components/GroupDates";
import { GroupSafety } from "@/components/FellowshipSafety";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/UserContext";
import { useTripChatCrypto } from "@/hooks/useTripChatCrypto";
import { useTripEvents } from "@/hooks/useTripEvents";
import { formatDateTime } from "@/lib/format";
import { api } from "@/services/api";
import type { Trip } from "@/types/trip";

export default function FellowshipChat() {
  const { id } = useParams();
  const { user } = useAuth();
  const trip = useQuery({
    queryKey: ["chat-membership", user?._id, id],
    queryFn: () => api.getTrip(id!, true),
    enabled: !!user && !!id,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });
  return (
    <>
      <Navbar />
      <main
        id="main-content"
        className="container mx-auto max-w-5xl space-y-5 px-4 pb-12 pt-24"
      >
        {trip.isPaused && !trip.data ? (
          <p role="status">You’re offline. Reconnect to open the group.</p>
        ) : trip.isPending ? (
          <p role="status">Checking group access…</p>
        ) : !user ||
          !trip.data?.fellowship ||
          !trip.data.role ||
          trip.isError ? (
          <div role="alert" className="space-y-3">
            <h1 className="text-2xl">Chat unavailable</h1>
            <p>
              Only current members can open this conversation. Check your
              connection or return to My trips.
            </p>
            <Button variant="outline" onClick={() => void trip.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <Conversation
            key={user._id + id}
            trip={trip.data}
            userId={user._id}
            refresh={() => void trip.refetch()}
          />
        )}
      </main>
    </>
  );
}

function Conversation({
  trip,
  userId,
  refresh,
}: {
  trip: Trip;
  userId: string;
  refresh: () => void;
}) {
  const id = trip._id;
  const crypto = useTripChatCrypto(
    id,
    userId,
    true,
    "personal",
    undefined,
    true,
  );
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(!navigator.onLine);
  const log = useRef<HTMLDivElement>(null);
  const history = useInfiniteQuery({
    queryKey: ["fellowship-messages", userId, id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.getTripComments(id, { idea: true, before: pageParam }),
    getNextPageParam: (page) => page.nextCursor || undefined,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchInterval: 15000,
    refetchOnWindowFocus: true,
  });
  const { refetch } = history;
  const { retry, syncRows, status } = crypto;
  const polls = useQuery({
    queryKey: ["group-dates", id, userId],
    queryFn: () => api.getTripPolls(id, true),
    gcTime: 0,
    retry: false,
    refetchInterval: 30000,
  });
  const keyless = status === "keyless";
  const isHost = trip.role === "owner";
  const members = useQuery({
    queryKey: ["chat-members", userId, id],
    queryFn: () => api.getTripMembers(id, true),
    enabled: keyless && !isHost,
    retry: false,
    staleTime: 60000,
  });
  const hostName = members.data?.members.find(
    (member) => member.role === "owner",
  )?.label;
  const askedForKey = useRef(false);
  const [hostEmailed, setHostEmailed] = useState(false);
  useEffect(() => {
    if (!keyless || isHost || askedForKey.current) return;
    askedForKey.current = true;
    api
      .requestChatKeyShare(id, true)
      .then((result) => setHostEmailed(result.hostEmailed === true))
      .catch(() => {
        askedForKey.current = false;
      });
  }, [keyless, isHost, id]);
  useTripEvents(id, {
    idea: true,
    onTripUpdated: refresh,
    onPollEvent: () => void polls.refetch(),
    onCommentEvent: () => void refetch(),
  });
  useEffect(() => {
    const reconnect = () => {
      setOffline(false);
      retry();
      void refetch();
    };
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
  const following = useRef(true);
  const end = useRef<HTMLDivElement>(null);
  const [unseen, setUnseen] = useState(false);
  function jumpToLatest() {
    following.current = true;
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
    setUnseen(false);
  }
  useEffect(() => {
    if (!latest || history.isError || !end.current) return;
    if (following.current) jumpToLatest();
    else setUnseen(true);
    const marker = end.current;
    let visible = false;
    let marked = false;
    function markRead() {
      if (!visible || marked || document.hidden || status !== "ready") return;
      marked = true;
      void api.markTripRead(id, true).catch(() => {
        marked = false;
      });
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) setUnseen(false);
      markRead();
    });
    observer.observe(marker);
    document.addEventListener("visibilitychange", markRead);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", markRead);
    };
  }, [latest, id, status, history.isError]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || sending || status !== "ready" || offline) return;
    setSending(true);
    setError("");
    try {
      const payload = await crypto.encryptOutgoing(text.trim());
      if (!payload.e2ee)
        throw new Error(
          "Encryption is unavailable. Your message was not sent.",
        );
      const { comment } = await api.addTripComment(id, payload, true);
      crypto.rememberPlaintext(comment._id, text.trim());
      following.current = true;
      setText("");
      await refetch();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Could not send your message. Please retry.",
      );
    } finally {
      setSending(false);
    }
  }

  const rows =
    history.data?.pages.flatMap((page) => page.comments).reverse() ?? [];
  return (
    <>
      <WorkspaceHeader trip={trip} active="chat" />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        {/* On small screens the conversation comes first so the composer is
            reachable without scrolling past decisions and safety tools. */}
        <aside className="order-last min-w-0 space-y-3 lg:order-none lg:col-start-2 lg:row-start-1">
          {!trip.cancelledAt &&
            (trip.status === "draft" || trip.status === "planned") && (
              <GroupDates
                trip={trip}
                userId={userId}
                crypto={crypto}
                polls={polls.data?.polls}
                failed={polls.isError || polls.isPaused}
                refresh={() => {
                  refresh();
                  void polls.refetch();
                }}
              />
            )}
          <GroupSafety id={id} userId={userId} />
        </aside>
        <section
          className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-6 lg:col-start-1 lg:row-start-1"
          aria-label="Group conversation"
        >
          {offline ? (
            <p role="status">
              You’re offline. Messages will refresh when you reconnect.
            </p>
          ) : status === "ready" ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <LockKeyhole className="size-4" aria-hidden="true" />
              New messages are end-to-end encrypted
            </p>
          ) : status === "starting" || status === "bootstrap" ? (
            <p role="status">Setting up secure chat…</p>
          ) : (
            <div role="status" className="space-y-2 text-sm">
              <p>
                {keyless
                  ? waitingForKeyCopy(isHost, hostName, hostEmailed)
                  : crypto.error || "This device can’t open secure chat yet."}
              </p>
              <Button variant="outline" onClick={retry}>
                Retry secure chat
              </Button>
            </div>
          )}
          {history.isError ? (
            <div role="alert">
              Couldn’t load the conversation.{" "}
              <Button variant="link" onClick={() => void refetch()}>
                Retry messages
              </Button>
            </div>
          ) : history.isPending ? (
            <p role="status">Loading messages…</p>
          ) : !rows.length ? (
            <div className="py-2 text-center">
              <JourneyIllustration scene="fire" />
              <h2 className="mt-2 font-display text-xl font-semibold">
                {trip.role === "viewer"
                  ? "No messages yet"
                  : "Say hello to your fellowship"}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {trip.role === "viewer"
                  ? "The group’s conversation will appear here."
                  : "What’s one thing you’d like to do together?"}
              </p>
            </div>
          ) : (
            <div
              ref={log}
              role="log"
              tabIndex={0}
              aria-label="Messages"
              className="max-h-[45dvh] space-y-4 overflow-y-auto px-1"
              onScroll={(event) => {
                const el = event.currentTarget;
                following.current =
                  el.scrollHeight - el.scrollTop - el.clientHeight < 32;
                if (following.current) setUnseen(false);
              }}
            >
              {history.hasNextPage && (
                <Button
                  variant="ghost"
                  disabled={history.isFetchingNextPage}
                  onClick={() => void history.fetchNextPage()}
                >
                  Earlier messages
                </Button>
              )}
              {rows.map((row) => (
                <div
                  key={row._id}
                  className={
                    row.isYou
                      ? "ml-auto w-fit max-w-[85%]"
                      : "w-fit max-w-[85%]"
                  }
                >
                  <p className="mb-1 text-xs text-muted-foreground">
                    {row.isYou ? "You" : row.label} ·{" "}
                    {formatDateTime(row.createdAt)}
                  </p>
                  <p
                    className={
                      "whitespace-pre-wrap break-words rounded-2xl px-4 py-3 " +
                      (row.isYou
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted")
                    }
                  >
                    {row.deletedAt
                      ? "Message removed"
                      : crypto.plaintextOf(row) ||
                        "This device can’t decrypt this message yet."}
                  </p>
                </div>
              ))}
              <div ref={end} className="h-px" aria-hidden="true" />
            </div>
          )}
          {unseen && (
            <Button type="button" variant="outline" onClick={jumpToLatest}>
              Jump to latest messages
            </Button>
          )}
          {trip.role === "viewer" ? (
            <p>You have read-only access.</p>
          ) : (
            <form
              onSubmit={send}
              // Sticks above the mobile bottom navigation: --walk-bar is the
              // nav height plus the safe-area inset (0 where there's no nav).
              className="sticky bottom-[var(--walk-bar,0px)] z-10 -mx-4 -mb-4 flex items-end gap-2 rounded-b-2xl border-t bg-card px-4 pb-4 pt-4 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6"
            >
              <div className="min-w-0 flex-1">
                <label htmlFor="message" className="sr-only">
                  Message the group
                </label>
                <Textarea
                  id="message"
                  rows={2}
                  className="min-h-12 resize-y rounded-xl"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={2000}
                  disabled={sending}
                  placeholder="Message the group…"
                />
                {error && <p role="alert">{error}</p>}
              </div>
              <Button
                type="submit"
                aria-label={sending ? "Sending…" : "Send message"}
                className="size-12 shrink-0 rounded-full"
                disabled={
                  !text.trim() ||
                  sending ||
                  offline ||
                  history.isError ||
                  status !== "ready"
                }
              >
                <Send aria-hidden="true" className="size-4" />
              </Button>
            </form>
          )}
        </section>
      </div>
    </>
  );
}

/**
 * The chat is end-to-end encrypted, so a new member's device needs a browser
 * that already holds the key to share it. Usually that is the host's.
 */
function waitingForKeyCopy(
  isHost: boolean,
  hostName?: string,
  hostEmailed = false,
): string {
  if (isHost)
    return "Messages will appear once you open this chat on a device that can already read it, or another member opens it. This page checks again on its own.";
  const host = hostName ? `${hostName}, the host,` : "the host";
  return `Messages will appear here once ${host} next opens the chat. ${hostEmailed ? "We’ve emailed them, and they" : "They"}’ll see a reminder when they next visit. This page checks again on its own.`;
}
