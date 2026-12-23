import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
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
    </header>
  );
}
