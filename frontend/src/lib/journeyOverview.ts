import type { Trip } from "@/types/trip";

export function journeyOverview(trip: Trip, today: string) {
  const past =
    !!trip.cancelledAt ||
    trip.status === "completed" ||
    (!trip.isIdeaDraft && !!trip.endDate && trip.endDate.slice(0, 10) < today);
  const owner = trip.role === "owner";
  const queue = !past && owner && (trip.pendingJoinRequests ?? 0) > 0;
  const group = (trip.members?.length ?? 0) > 1;
  const category = past
    ? "past"
    : trip.role && !owner
      ? "joined"
      : trip.recruitment || group || queue
        ? "hosting"
        : "plans";
  const title = trip.title || trip.tripDetails?.trip_title || "Untitled trip";
  const chat =
    !past &&
    !queue &&
    trip.status !== "ongoing" &&
    !!trip.fellowship &&
    (group || category === "joined");
  const action = past
    ? trip.cancelledAt
      ? "View cancelled trip"
      : "View past trip"
    : queue
      ? "Review requests (" + trip.pendingJoinRequests + ")"
      : trip.status === "ongoing"
        ? "View itinerary"
        : chat
          ? "Open group chat"
          : owner && trip.recruitment
            ? "Manage invitation"
            : trip.isIdeaDraft
              ? "Review draft"
              : "View plan";
  return {
    trip,
    category,
    title,
    queue,
    action,
    chat,
    priority: queue
      ? 0
      : trip.status === "ongoing"
        ? 1
        : group || category === "joined"
          ? 2
          : 3,
  };
}
