import { JourneyIllustration } from "@/components/fellowship/JourneyEmpty";
import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { withItineraryDefaults } from "@/lib/itineraryDefaults";
import type { Trip } from "@/types/trip";

const Tracker = lazy(() =>
  import("@/components/dashboard/ExpenseTracker").then((module) => ({
    default: module.ExpenseTracker,
  })),
);

export function WorkspacePanel({
  trip,
  section,
  canEdit,
  onUpdated,
}: {
  trip: Trip;
  section: "itinerary" | "expenses";
  canEdit: boolean;
  onUpdated: (trip: Trip) => void;
}) {
  if (trip.isIdeaDraft)
    return (
      <section className="mx-auto max-w-2xl space-y-4 rounded-3xl border bg-card p-6 text-center">
        <JourneyIllustration scene={section==="expenses"?"wallet":"map"}/>
        <h2 className="font-display text-2xl">
          {section === "expenses"
            ? "Expenses open with the itinerary"
            : "No itinerary yet"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {trip.cancelledAt || trip.status === "completed"
            ? "This journey ended before a plan was added."
            : canEdit
              ? "Add a first day to start planning together and tracking shared costs."
              : "The host or an editor can add the group’s first plan."}
        </p>
        {canEdit && !trip.cancelledAt && trip.status !== "completed" && (
          <Button asChild>
            <Link to={"/fellowships/" + trip._id + "/plan"}>
              Create itinerary
            </Link>
          </Button>
        )}
      </section>
    );
  const plan = withItineraryDefaults(trip.tripDetails);
  return (
    <section aria-label="Group expenses" className="mx-auto max-w-5xl">
      <Suspense fallback={<p role="status">Opening expenses…</p>}>
        <Tracker
          tripId={trip._id}
          expenses={trip.expenses ?? []}
          participants={trip.participants ?? []}
          baseCurrency={trip.finance?.baseCurrency || "INR"}
          exchangeRates={trip.finance?.exchangeRates}
          ratesUpdatedAt={trip.finance?.ratesUpdatedAt}
          plannedBudget={plan.budget_breakdown}
          daysCount={plan.duration_days}
          canEdit={canEdit && !trip.cancelledAt}
          onUpdated={onUpdated}
        />
      </Suspense>
    </section>
  );
}
