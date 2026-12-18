import { useEffect, useState } from "react";
import type { Trip } from "@/types/trip";

export function useInvitationExpired(trip: Trip) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const month = trip.fellowship?.month;
  return Boolean((month && month < new Date(now).toISOString().slice(0, 7)) ||
    (trip.startDate && Date.parse(trip.startDate) <= now) ||
    (trip.invitationExpiresAt && Date.parse(trip.invitationExpiresAt) <= now));
}
