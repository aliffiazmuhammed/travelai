import { Link } from "react-router-dom";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/UserContext";
import { api } from "@/services/api";
import type { Trip } from "@/types/trip";
import {
  workspaceLink,
  workspaceSections,
  type WorkspaceSection,
} from "@/lib/fellowshipWorkspace";

export function WorkspaceHeader({
  trip,
  active,
}: {
  trip: Trip;
  active: WorkspaceSection;
}) {
  const { user } = useAuth();
  const isHost =
    trip.role === "owner" ||
    !!trip.members?.some(
      (member) => member.role === "owner" && member.userId === user?._id,
    );
  // Opening the chat shares the key, so there is nothing to prompt there.
  const waiting = useQuery({
    queryKey: ["chat-key-waiting", user?._id, trip._id],
    queryFn: () => api.getChatKeyWaiting(trip._id, true),
    enabled: isHost && active !== "chat" && !!user,
    retry: false,
    staleTime: 60000,
  });
  const count = waiting.data?.waiting ?? 0;
  return (
    <header className="mx-auto w-full max-w-5xl space-y-4">
      <Link
        className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-primary"
        to="/dashboard"
      >
        <ArrowLeft aria-hidden className="size-4" />
        My journeys
      </Link>
      <div>
        <p className="partner-kicker break-words">
          {trip.fellowship?.destination}
        </p>
        <h1 className="mt-2 break-words font-display text-3xl sm:text-4xl">
          {trip.title || trip.tripDetails?.trip_title || "Your fellowship"}
        </h1>
      </div>
      <nav
        aria-label="Fellowship workspace"
        className="grid grid-cols-4 border-b sm:flex sm:gap-6"
      >
        {workspaceSections.map((section) => (
          <Link
            key={section}
            aria-current={active === section ? "page" : undefined}
            className={
              "flex min-h-11 items-center justify-center border-b-2 text-xs font-semibold capitalize sm:text-sm " +
              (active === section
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-primary")
            }
            to={workspaceLink(trip._id, section)}
          >
            {section}
          </Link>
        ))}
      </nav>
      {count > 0 && active !== "chat" && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm"
        >
          <LockKeyhole aria-hidden className="size-4 text-primary" />
          {count === 1
            ? "1 member is waiting to read the group chat."
            : `${count} members are waiting to read the group chat.`}{" "}
          <Link
            className="font-semibold text-primary underline-offset-4 hover:underline"
            to={workspaceLink(trip._id, "chat")}
          >
            Open chat to let them in
          </Link>
        </p>
      )}
    </header>
  );
}
