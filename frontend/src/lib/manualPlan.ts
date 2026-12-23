import type { TravelPace, Trip } from "@/types/trip";

export type ManualPlanMode = "blank" | "draft";

export interface ManualPlanDayDraft {
  id: string;
  title: string;
  activitiesText: string;
}

export interface ManualPlanFormValues {
  mode: ManualPlanMode;
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  budgetPerPerson: string;
  pace: TravelPace;
  days: ManualPlanDayDraft[];
}

export interface ManualPlanPayload {
  baseRev: number;
  attemptId?: string;
  mode: ManualPlanMode;
  title: string;
  startDate?: string | null;
  endDate?: string | null;
  budgetPerPerson?: number | null;
  pace?: TravelPace;
  days: Array<{
    title: string;
    activities: string[];
  }>;
}

function mapFellowshipPace(pace?: string): TravelPace {
  if (pace === "relaxed") return "relaxed";
  if (pace === "active") return "packed";
  return "balanced";
}

function dayCountBetween(startIso: string, endIso: string): number {
  if (!startIso || !endIso || endIso < startIso) return 0;
  const span = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 86_400_000) + 1;
  return Math.min(30, Math.max(1, span));
}

export function buildEmptyDays(count: number): ManualPlanDayDraft[] {
  const safeCount = Math.min(30, Math.max(0, count));
  return Array.from({ length: safeCount }, (_, index) => ({
    id: `day-${index + 1}`,
    title: `Day ${index + 1}`,
    activitiesText: "",
  }));
}

/**
 * Prefills manual plan fields from agreed trip/fellowship data without
 * fabricating dates, budgets, activities, or coordinates.
 */
export function prefillManualPlan(trip: Trip): ManualPlanFormValues {
  const startDate = trip.startDate ? String(trip.startDate).slice(0, 10) : "";
  const endDate = trip.endDate ? String(trip.endDate).slice(0, 10) : "";
  const fellowshipBudget = trip.fellowship?.budget;
  const existingBudget = trip.tripDetails?.budget_per_person;
  const budgetValue =
    typeof existingBudget === "number" && existingBudget > 0
      ? String(existingBudget)
      : fellowshipBudget?.max && fellowshipBudget.max > 0
        ? String(fellowshipBudget.max)
        : "";
  const span = startDate && endDate ? dayCountBetween(startDate, endDate) : 0;
  const existingDays = trip.tripDetails?.day_by_day_itinerary ?? [];
  const days: ManualPlanDayDraft[] =
    existingDays.length > 0
      ? existingDays.map((day, index) => ({
          id: `day-${day.day || index + 1}`,
          title: day.title || `Day ${day.day || index + 1}`,
          activitiesText: (day.activities ?? [])
            .map((a) => (typeof a === "string" ? a : a.title || a.name || ""))
            .filter(Boolean)
            .join("\n"),
        }))
      : span > 0
        ? buildEmptyDays(span)
        : buildEmptyDays(1);

  return {
    mode: existingDays.length > 0 ? "draft" : "blank",
    title: trip.title || trip.tripDetails?.trip_title || "",
    destination: trip.fellowship?.destination || "",
    startDate,
    endDate,
    budgetPerPerson: budgetValue,
    pace: mapFellowshipPace(trip.fellowship?.pace),
    days,
  };
}

/**
 * Validates and converts the manual plan form into the API payload.
 * Throws a readable message when validation fails.
 */
export function toManualPlanPayload(
  values: ManualPlanFormValues,
  baseRev: number,
  attemptId?: string
): ManualPlanPayload {
  const title = values.title.trim();
  if (!title) throw new Error("Add a plan title.");
  if (title.length > 120) throw new Error("Keep the plan title under 120 characters.");

  const hasStart = Boolean(values.startDate);
  const hasEnd = Boolean(values.endDate);
  if (hasStart !== hasEnd) {
    throw new Error("Choose both a start and end date, or leave both blank.");
  }
  if (hasStart && hasEnd) {
    if (values.endDate < values.startDate) {
      throw new Error("End date must be on or after the start date.");
    }
    const span = Math.round((Date.parse(values.endDate) - Date.parse(values.startDate)) / 86_400_000) + 1;
    if (span > 30) {
      throw new Error("Manual plans can span at most 30 days.");
    }
  }

  let budgetPerPerson: number | null = null;
  const rawBudget = values.budgetPerPerson.trim();
  if (rawBudget) {
    const parsed = Number(rawBudget);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100_000_000) {
      throw new Error("Enter a valid per-person budget, or leave it blank.");
    }
    budgetPerPerson = Math.round(parsed);
  }

  const days =
    values.mode === "blank"
      ? []
      : values.days.map((day, index) => ({
          title: day.title.trim() || `Day ${index + 1}`,
          activities: day.activitiesText
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 20),
        }));

  return {
    baseRev,
    ...(attemptId ? { attemptId } : {}),
    mode: values.mode,
    title,
    startDate: hasStart ? values.startDate : null,
    endDate: hasEnd ? values.endDate : null,
    budgetPerPerson,
    pace: values.pace,
    days,
  };
}
