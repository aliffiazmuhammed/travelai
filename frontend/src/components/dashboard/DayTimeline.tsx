import React, { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ConfirmDestructive } from "@/components/ui/confirm-destructive";
import {
  Clock,
  MapPin,
  Utensils,
  Bed,
  Car,
  Ticket,
  Sparkles,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  GripVertical,
  ChevronUp,
  ChevronDown,
  SlidersHorizontal,
  Loader2,
  Wand2,
  MessageCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ActivityEditor } from "./ActivityEditor";
import { TripPhotoField } from "./TripPhotoField";
import { WeatherAdvisoryPanel, WeatherBadge } from "./WeatherAdvisory";
import { buildLegs, formatDistance, formatDuration, isValidCoord, totalRoute } from "@/lib/geo";
import { activityTime, activityTimeLabel } from "@/lib/itineraryTruth";
import { hasSignificantRisk } from "@/lib/weather";
import type { GeoLeg, LatLng } from "@/lib/geo";
import type { ActivityItem, DailyWeather, ItineraryData, MediaRef } from "@/types/trip";

interface DayTimelineProps {
  itinerary: ItineraryData["day_by_day_itinerary"];
  agencyEditing?: boolean;
  focusDay?: number;
  /** Owning trip — enables day and activity photo uploads when present. */
  tripId?: string;
  onUpdateItinerary?: (updated: ItineraryData["day_by_day_itinerary"]) => void;
  /** Persist a single activity change. Falls back to local update when omitted. */
  onUpdateActivity?: (
    dayNumber: number,
    activityIndex: number,
    activity: ActivityItem
  ) => void;
  /** Persist reordering activities within a day. Falls back to local update when omitted. */
  onReorderActivities?: (dayNumber: number, order: number[]) => void;
  /** Move an entire day to a new position. When omitted, day reordering is hidden. */
  onMoveDay?: (fromIndex: number, toIndex: number) => void;
  /** Shows a subtle busy state while a change is persisting to the server. */
  isPersisting?: boolean;
  /** Per-day weather forecasts keyed by day number (Milestone 4.4). */
  weatherByDay?: Record<number, DailyWeather>;
  /**
   * Opens the weather-aware alternative dialog for a day. When omitted the
   * "Suggest indoor alternative" action is hidden. The dialog itself lives in
   * `ItineraryDisplay` so the map's weather-routing card can trigger it too.
   */
  onSuggestAlternative?: (dayNumber: number) => void;
  /** Day whose alternative is currently being generated (shows a spinner). */
  alternativeLoadingDay?: number | null;
  /**
   * Live comment counts per day number (F6b2). Days carrying a discussion show
   * a small "how many comments" chip on their pill and header card; read-only
   * — clicking is left to the trip chat drawer.
   */
  commentCounts?: Record<string, number>;
  /** Optional handler to add the first day when an itinerary starts blank. */
  onAddFirstDay?: () => void;
}

interface DragState {
  dayIndex: number;
  actIndex: number;
}

/** Extracts a valid `[lat, lng]` from an activity (or returns null). */
function activityCoords(activity: ActivityItem | string): LatLng | null {
  if (typeof activity !== "object" || activity === null) return null;
  const coords = activity.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const pair: [number, number] = [Number(coords[0]), Number(coords[1])];
  return isValidCoord(pair) ? pair : null;
}

export const DayTimeline: React.FC<DayTimelineProps> = ({
  itinerary,
  agencyEditing,
  focusDay,
  tripId,
  onUpdateItinerary,
  onUpdateActivity,
  onReorderActivities,
  onMoveDay,
  isPersisting,
  weatherByDay,
  onSuggestAlternative,
  alternativeLoadingDay,
  commentCounts,
  onAddFirstDay,
}) => {
  // F6b2: day chips read `dayCounts`, whose keys are strings — normalize here.
  const commentCount = (day: number): number =>
    commentCounts?.[String(day)] ?? 0;
  const [selectedDay, setSelectedDay] = useState<number | "all">("all");
  const [editingDayIndex, setEditingDayIndex] = useState<number | null>(null);
  const [editingActivityIndex, setEditingActivityIndex] = useState<number | null>(null);
  const [editingText, setEditingText] = useState<string>("");
  const [newActivityText, setNewActivityText] = useState<string>("");
  const [activeNewDay, setActiveNewDay] = useState<number | null>(null);
  const [dayEntry, setDayEntry] = useState<{ day: number; kind: "stay" | "note"; value: string } | null>(null);
  const [removedActivity, setRemovedActivity] = useState<{
    day: number;
    dayTitle: string;
    index: number;
    activity: ActivityItem | string;
  } | null>(null);
  const hasRequestedDay = itinerary.some((day) => day.day === focusDay);

  useEffect(() => {
    if (!focusDay || !hasRequestedDay) return;
    const frame = requestAnimationFrame(() => {
      document.getElementById(`agency-itinerary-day-${focusDay}`)?.focus();
    });
    setSelectedDay(focusDay);
    return () => cancelAnimationFrame(frame);
  }, [focusDay, hasRequestedDay]);
  const [editorTarget, setEditorTarget] = useState<DragState | null>(null);
  // M7.4: deletion asks first. It is saved immediately through the itinerary
  // blob, so the dialog is the only chance to catch a mis-tap.
  const [deleteTarget, setDeleteTarget] = useState<
    (DragState & { day: number; title: string }) | null
  >(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dragOverState, setDragOverState] = useState<DragState | null>(null);

  const canEdit = Boolean(onUpdateItinerary);
  const canReorderDays = canEdit && Boolean(onMoveDay) && itinerary.length > 1;

  const daysToShow = useMemo(
    () => (selectedDay === "all" ? itinerary : itinerary.filter((d) => d.day === selectedDay)),
    [itinerary, selectedDay]
  );

  // --- Quick title edit (inline) ---
  const handleStartEdit = (dayIndex: number, actIndex: number, currentText: string) => {
    setEditingDayIndex(dayIndex);
    setEditingActivityIndex(actIndex);
    setEditingText(currentText);
  };

  const handleSaveEdit = (dayIndex: number, actIndex: number) => {
    if (!onUpdateItinerary || !editingText.trim()) return;
    const cloned = JSON.parse(JSON.stringify(itinerary));
    const current = cloned[dayIndex].activities[actIndex];
    if (typeof current === "object" && current !== null) {
      current.title = editingText.trim();
    } else {
      cloned[dayIndex].activities[actIndex] = editingText.trim();
    }
    onUpdateItinerary(cloned);
    setEditingDayIndex(null);
    setEditingActivityIndex(null);
    setEditingText("");
  };

  const handleDeleteActivity = (dayIndex: number, actIndex: number) => {
    if (!onUpdateItinerary) return;
    const target = itinerary[dayIndex];
    if (!target || target.activities[actIndex] === undefined) return;
    const activities = [...target.activities];
    const [removed] = activities.splice(actIndex, 1);
    const next = itinerary.map((day, index) => index === dayIndex ? { ...day, activities } : day);
    onUpdateItinerary(next);
    if (agencyEditing) {
      setRemovedActivity({ day: target.day, dayTitle: target.title, index: actIndex, activity: removed });
    }
  };

  const undoDay = removedActivity && (
    itinerary.find((day) => day.day === removedActivity.day && day.title === removedActivity.dayTitle) ??
    itinerary.find((day) => day.title === removedActivity.dayTitle)
  );

  const undoRemoveActivity = () => {
    if (!onUpdateItinerary || !removedActivity || !undoDay) return;
    const restored = [...undoDay.activities];
    restored.splice(removedActivity.index, 0, removedActivity.activity);
    onUpdateItinerary(itinerary.map((day) => day === undoDay ? { ...day, activities: restored } : day));
    setRemovedActivity(null);
  };

  const saveDayEntry = () => {
    if (!dayEntry?.value.trim() || !onUpdateItinerary) return;
    const value = dayEntry.value.trim();
    onUpdateItinerary(itinerary.map((day) => {
      if (day.day !== dayEntry.day) return day;
      return dayEntry.kind === "stay"
        ? { ...day, stay_recommendations: [...day.stay_recommendations, { name: value }] }
        : { ...day, pro_tip: [...day.pro_tip, value] };
    }));
    setDayEntry(null);
  };

  const handleAddActivity = (dayIndex: number) => {
    if (!onUpdateItinerary || !newActivityText.trim()) return;
    const cloned = JSON.parse(JSON.stringify(itinerary));
    cloned[dayIndex].activities.push(newActivityText.trim());
    onUpdateItinerary(cloned);
    setNewActivityText("");
    setActiveNewDay(null);
  };

  const handleSetDayImage = (dayIndex: number, image: MediaRef | undefined) => {
    if (!onUpdateItinerary) return;
    const cloned = JSON.parse(JSON.stringify(itinerary));
    if (image) cloned[dayIndex].image = image;
    else delete cloned[dayIndex].image;
    onUpdateItinerary(cloned);
  };

  // --- Full-detail activity edit (via modal) ---
  const handleSaveActivityDetails = (activity: ActivityItem) => {
    if (!editorTarget) return;
    const { dayIndex, actIndex } = editorTarget;
    const dayNumber = itinerary[dayIndex]?.day;
    if (onUpdateActivity && dayNumber != null) {
      onUpdateActivity(dayNumber, actIndex, activity);
    } else if (onUpdateItinerary) {
      const cloned = JSON.parse(JSON.stringify(itinerary));
      cloned[dayIndex].activities[actIndex] = activity;
      onUpdateItinerary(cloned);
    }
    setEditorTarget(null);
  };

  // --- Reorder activities within a day ---
  const applyReorder = (dayIndex: number, from: number, to: number) => {
    if (from === to) return;
    const activities = itinerary[dayIndex]?.activities || [];
    const order = Array.from({ length: activities.length }, (_, i) => i);
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);

    const dayNumber = itinerary[dayIndex]?.day;
    if (onReorderActivities && dayNumber != null) {
      onReorderActivities(dayNumber, order);
    } else if (onUpdateItinerary) {
      const cloned = JSON.parse(JSON.stringify(itinerary));
      cloned[dayIndex].activities = order.map((i) => activities[i]);
      onUpdateItinerary(cloned);
    }
  };

  // --- Move a whole day up/down ---
  const handleMoveDay = (dayIndex: number, direction: -1 | 1) => {
    if (!onMoveDay) return;
    const to = dayIndex + direction;
    if (to < 0 || to >= itinerary.length) return;
    onMoveDay(dayIndex, to);
  };

  // --- Weather-aware day alternative (Milestone 4.4) ---
  // Requesting/applying an alternative is owned by `ItineraryDisplay`, which
  // renders the dialog; here we only surface the trigger and its busy state.

  const editorActivity =
    editorTarget != null
      ? itinerary[editorTarget.dayIndex]?.activities?.[editorTarget.actIndex] ?? null
      : null;
  const editorDayNumber =
    editorTarget != null ? itinerary[editorTarget.dayIndex]?.day ?? 1 : 1;

  if (itinerary.length === 0) {
    return (
      <Card className="rounded-2xl border border-dashed border-border bg-card/60">
        <CardContent className="flex flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="font-display text-xl font-semibold text-foreground">
            No days planned yet
          </p>
          <p className="max-w-md text-sm text-muted-foreground">
            Start adding days whenever the group is ready. The map and cost views appear
            once locations or a budget are added.
          </p>
          {canEdit && onAddFirstDay && (
            <Button type="button" onClick={onAddFirstDay} className="gap-2">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Day 1
            </Button>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-8">
      {removedActivity && undoDay && canEdit && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3">
          <span role="status" className="text-sm">Activity removed from Day {undoDay.day}.</span>
          <Button type="button" variant="outline" size="sm" onClick={undoRemoveActivity}>Undo</Button>
        </div>
      )}
      {/* Horizontal Day Selector Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
        <Button
          type="button"
          size="sm"
          variant={selectedDay === "all" ? "default" : "outline"}
          onClick={() => setSelectedDay("all")}
          className={cn(
            "rounded-2xl px-4 text-xs font-bold shrink-0 transition-all",
            selectedDay === "all"
              ? "bg-primary text-primary-foreground shadow-md"
              : "border-border/80 hover:bg-muted/80 text-foreground"
          )}
        >
          All Days ({itinerary.length})
        </Button>

        {itinerary.map((d) => (
          <Button
            key={d.day}
            type="button"
            size="sm"
            variant={selectedDay === d.day ? "default" : "outline"}
            onClick={() => setSelectedDay(d.day)}
            className={cn(
              "rounded-2xl px-4 text-xs font-bold shrink-0 transition-all flex items-center gap-1.5",
              selectedDay === d.day
                ? "bg-primary text-primary-foreground shadow-md"
                : "border-border/80 hover:bg-muted/80 text-foreground"
            )}
          >
            <span>Day {d.day}</span>
            {commentCount(d.day) > 0 && (
              <span
                title={`${commentCount(d.day)} comment${commentCount(d.day) === 1 ? "" : "s"} on this day`}
                className={cn(
                  "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0 text-xs font-black leading-4",
                  selectedDay === d.day
                    ? "bg-primary-foreground/25 text-primary-foreground"
                    : "bg-primary/10 text-primary"
                )}
              >
                <MessageCircle className="w-2.5 h-2.5" />
                {commentCount(d.day)}
              </span>
            )}
            {d.permit_required && (
              <span className="w-1.5 h-1.5 rounded-full bg-warning" />
            )}
          </Button>
        ))}

        {isPersisting && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground shrink-0 pl-1">
            <Loader2 className="w-3 h-3 animate-spin" />
            Saving
          </span>
        )}
      </div>

      {/* Vertical Timeline Feed */}
      <div className="relative pl-12 sm:pl-16 space-y-12 before:absolute before:left-4 sm:before:left-5 before:top-8 sm:before:top-10 before:bottom-4 before:w-0.5 before:bg-gradient-to-b before:from-primary before:via-accent before:to-muted">
        {daysToShow.map((dayData) => {
          const actualDayIndex = itinerary.findIndex((d) => d.day === dayData.day);
          const cleanTitle = dayData.title.replace(/^day\s*\d+\s*[:\-–]\s*/i, "");
          const dayWeather = weatherByDay?.[dayData.day];

          // Straight-line distance / travel-time hints between located activities
          const coordsList = dayData.activities.map(activityCoords);
          const dayPoints = coordsList.filter((c): c is LatLng => c !== null);
          const dayTotals = totalRoute(dayPoints, "drive");
          const legByIndex: (GeoLeg | null)[] = [];
          {
            let previous: LatLng | null = null;
            coordsList.forEach((coords) => {
              legByIndex.push(
                coords && previous ? buildLegs([previous, coords], "drive")[0] : null
              );
              if (coords) previous = coords;
            });
          }

          return (
            <div
              key={dayData.day}
              id={agencyEditing ? `agency-itinerary-day-${dayData.day}` : undefined}
              tabIndex={agencyEditing ? -1 : undefined}
              className="relative scroll-mt-36 space-y-6"
            >
              {/* Day Milestone Marker */}
              {/* Two layers so the badge stays opaque: the rail behind it is
                  continuous, and a translucent fill alone let it show through. */}
              <div className="absolute -left-12 sm:-left-16 top-0 w-8 sm:w-10 flex items-center justify-center">
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-background flex items-center justify-center">
                  <div className="w-full h-full rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs sm:text-sm">
                    {dayData.day}
                  </div>
                </div>
              </div>

              {/* Day Header Card */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold tracking-wide text-primary">
                      Day {dayData.day}
                    </span>
                    {commentCount(dayData.day) > 0 && (
                      <Badge
                        title={`${commentCount(dayData.day)} comment${commentCount(dayData.day) === 1 ? "" : "s"} on this day`}
                        variant="outline"
                        className="text-xs font-semibold gap-1 border-border/60 text-muted-foreground"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>
                          {commentCount(dayData.day)} comment
                          {commentCount(dayData.day) === 1 ? "" : "s"}
                        </span>
                      </Badge>
                    )}
                    {dayData.permit_required && (
                      <Badge className="bg-warning/10 text-warning-ink border-warning/30 dark:border-warning/40 text-xs font-semibold gap-1">
                        <Ticket className="w-3 h-3" />
                        <span>Permit Required</span>
                      </Badge>
                    )}
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold text-foreground">
                    {cleanTitle}
                  </h3>
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground font-medium">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    <span>{dayData.activities.length} Key Activities</span>
                  </div>

                  {dayPoints.length >= 2 && (
                    <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground font-medium">
                      <Car className="w-3.5 h-3.5 text-primary" />
                      <span>
                        ≈ {formatDistance(dayTotals.km)} · ~{formatDuration(dayTotals.minutes)} drive
                      </span>
                    </div>
                  )}

                  {/* Day reorder controls */}
                  {canReorderDays && selectedDay === "all" && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Move this day earlier"
                        title="Move this day earlier"
                        disabled={actualDayIndex <= 0 || isPersisting}
                        onClick={() => handleMoveDay(actualDayIndex, -1)}
                        className="h-9 w-9 rounded-lg text-muted-foreground hover:text-primary coarse:h-11 coarse:w-11"
                      >
                        <ChevronUp className="w-4 h-4" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Move this day later"
                        title="Move this day later"
                        disabled={
                          actualDayIndex >= itinerary.length - 1 || isPersisting
                        }
                        onClick={() => handleMoveDay(actualDayIndex, 1)}
                        className="h-9 w-9 rounded-lg text-muted-foreground hover:text-primary coarse:h-11 coarse:w-11"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {/* Day hero photo */}
              <TripPhotoField
                tripId={tripId}
                value={dayData.image}
                alt={cleanTitle || `Day ${dayData.day}`}
                variant="hero"
                label={`Add a cover photo for Day ${dayData.day}`}
                onChange={
                  canEdit && tripId
                    ? (image) => handleSetDayImage(actualDayIndex, image)
                    : undefined
                }
              />

              {/* Weather advisory + AI alternative (Milestone 4.4) */}
              {(dayWeather || (onSuggestAlternative && canEdit)) && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {dayWeather && <WeatherBadge day={dayWeather} />}
                    {onSuggestAlternative && canEdit && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={alternativeLoadingDay === dayData.day}
                        onClick={() => onSuggestAlternative(dayData.day)}
                        className={cn(
                          "rounded-xl text-xs font-bold h-7 gap-1.5",
                          hasSignificantRisk(dayWeather)
                            ? "border-warning/60 text-warning-ink hover:bg-warning/10"
                            : "border-primary/40 text-primary hover:bg-primary/10"
                        )}
                      >
                        {alternativeLoadingDay === dayData.day ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Wand2 className="w-3 h-3" />
                        )}
                        <span>
                          {hasSignificantRisk(dayWeather)
                            ? "Suggest indoor alternative"
                            : "Suggest an alternative day"}
                        </span>
                      </Button>
                    )}
                  </div>
                  <WeatherAdvisoryPanel day={dayWeather} />
                </div>
              )}

              {/* Activities Flow */}
              <div className="space-y-3">
                {dayData.activities.map((activity, actIdx) => {
                  const isEditing =
                    editingDayIndex === actualDayIndex &&
                    editingActivityIndex === actIdx;
                  const storedTime = activityTime(activity);
                  const timeLabel = activityTimeLabel(activity, actIdx);

                  const isObj = typeof activity === "object" && activity !== null;
                  const actTitle = isObj
                    ? (activity.title || activity.name || "")
                    : String(activity);
                  const actDesc = isObj ? activity.description : null;
                  const actLoc = isObj ? (activity.location_name || activity.location) : null;
                  const actCost = isObj ? activity.approx_cost : null;

                  const leg = legByIndex[actIdx];

                  const isDragging =
                    dragState?.dayIndex === actualDayIndex &&
                    dragState?.actIndex === actIdx;
                  const isDragTarget =
                    dragOverState?.dayIndex === actualDayIndex &&
                    dragOverState?.actIndex === actIdx &&
                    !isDragging;

                  return (
                    <React.Fragment key={`${dayData.day}-${actIdx}`}>
                    {actIdx > 0 && leg && leg.km >= 0.05 && (
                      <div className="flex items-center gap-2 -mt-1 pl-1 text-xs font-semibold text-muted-foreground">
                        <span className="w-px h-3.5 bg-border" />
                        <Car className="w-3.5 h-3.5 text-primary/70" />
                        <span className="text-foreground/80">{formatDistance(leg.km)}</span>
                        <span className="text-muted-foreground/50">·</span>
                        <span>~{formatDuration(leg.minutes)} drive</span>
                      </div>
                    )}
                    <Card
                      draggable={canEdit && !isEditing}
                      onDragStart={() => {
                        if (!canEdit) return;
                        setDragState({ dayIndex: actualDayIndex, actIndex: actIdx });
                      }}
                      onDragEnd={() => {
                        setDragState(null);
                        setDragOverState(null);
                      }}
                      onDragOver={(e) => {
                        if (!dragState || dragState.dayIndex !== actualDayIndex) return;
                        e.preventDefault();
                        setDragOverState({ dayIndex: actualDayIndex, actIndex: actIdx });
                      }}
                      onDragLeave={() => {
                        setDragOverState((prev) =>
                          prev && prev.actIndex === actIdx && prev.dayIndex === actualDayIndex
                            ? null
                            : prev
                        );
                      }}
                      onDrop={(e) => {
                        if (!dragState || dragState.dayIndex !== actualDayIndex) return;
                        e.preventDefault();
                        applyReorder(actualDayIndex, dragState.actIndex, actIdx);
                        setDragState(null);
                        setDragOverState(null);
                      }}
                      className={cn(
                        "border border-border/70 hover:border-primary/40 bg-card/70 backdrop-blur-sm shadow-xs rounded-2xl transition-all group",
                        isDragging && "opacity-50 ring-2 ring-primary/40",
                        isDragTarget && "ring-2 ring-primary border-primary/60"
                      )}
                    >
                      <CardContent className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                        <div className="flex items-start gap-2.5 flex-1 min-w-0">
                          {/* Drag handle — desktop only: HTML5 drag is unusable
                              on touch, so mobile reorders via the arrows in the
                              action row below. Keeping it hidden frees ~20px
                              of on-device text width. */}
                          {canEdit && (
                            <span
                              aria-hidden="true"
                              title="Drag to reorder activity"
                              className="hidden sm:block mt-1 text-muted-foreground/60 hover:text-primary cursor-grab active:cursor-grabbing shrink-0"
                            >
                              <GripVertical className="w-4 h-4" />
                            </span>
                          )}

                          {/* Stored time, or the stop's order — never a guessed slot */}
                          <div
                            className="w-8 h-8 rounded-xl bg-muted/60 flex items-center justify-center shrink-0 mt-0.5 shadow-2xs"
                            title={storedTime ? `Scheduled: ${storedTime}` : "Stop order"}
                          >
                            {storedTime ? (
                              <Clock className="w-4 h-4 text-primary" aria-hidden="true" />
                            ) : (
                              <span
                                className="text-xs font-bold text-muted-foreground"
                                aria-hidden="true"
                              >
                                {actIdx + 1}
                              </span>
                            )}
                          </div>

                          {isObj && activity.image && (
                            <TripPhotoField
                              tripId={tripId}
                              value={activity.image}
                              alt={actTitle}
                              variant="thumb"
                              className="mt-0.5"
                            />
                          )}

                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-overline font-bold text-muted-foreground">
                                {timeLabel}
                              </span>
                              {actLoc && (
                                <Badge variant="outline" className="text-xs px-2 py-0 border-border/60">
                                  <MapPin className="w-2.5 h-2.5 mr-1 text-primary" />
                                  {actLoc}
                                </Badge>
                              )}
                              {actCost != null && actCost > 0 && (
                                <Badge variant="secondary" className="text-xs px-2 py-0 text-success-ink">
                                  ₹{actCost}
                                </Badge>
                              )}
                            </div>

                            {isEditing ? (
                              <div className="flex items-center gap-2 mt-1">
                                <Input
                                  value={editingText}
                                  onChange={(e) => setEditingText(e.target.value)}
                                  className="h-8 text-xs"
                                  aria-label="Activity name"
                                  autoFocus
                                />
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Save activity name"
                                  title="Save activity name"
                                  className="h-9 w-9 text-success-ink hover:bg-success/10 coarse:h-11 coarse:w-11"
                                  onClick={() => handleSaveEdit(actualDayIndex, actIdx)}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  aria-label="Cancel renaming"
                                  title="Cancel renaming"
                                  className="h-9 w-9 text-muted-foreground hover:bg-muted coarse:h-11 coarse:w-11"
                                  onClick={() => {
                                    setEditingDayIndex(null);
                                    setEditingActivityIndex(null);
                                  }}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <p className="text-sm font-bold text-foreground leading-snug">
                                  {actTitle}
                                </p>
                                {actDesc && (
                                  <p className="text-sm sm:text-xs text-muted-foreground leading-relaxed">
                                    {actDesc}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Inline Actions — a bottom row on mobile (no hover on
                            touch, and a right column would starve the text),
                            the familiar right-hand stack on sm+. */}
                        {canEdit && !isEditing && (
                          <div className="flex flex-wrap items-center gap-1 border-t border-border/40 pt-2 -mb-0.5 sm:border-0 sm:pt-0 sm:mb-0 shrink-0 sm:opacity-70 sm:group-hover:opacity-100 transition-opacity">
                            <Button
                              type="button"
                              size={agencyEditing ? "sm" : "icon"}
                              variant="ghost"
                              aria-label="Move activity up"
                              title="Reorder up"
                              disabled={actIdx === 0}
                              className={cn("h-9 text-muted-foreground hover:text-primary rounded-lg inline-flex coarse:h-11 coarse:w-11", agencyEditing ? "w-auto gap-1 px-2 coarse:w-auto" : "w-9 sm:h-8 sm:w-8")}
                              onClick={() => applyReorder(actualDayIndex, actIdx, actIdx - 1)}
                            >
                              <ChevronUp className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                              {agencyEditing && <span>Move up</span>}
                            </Button>
                            <Button
                              type="button"
                              size={agencyEditing ? "sm" : "icon"}
                              variant="ghost"
                              aria-label="Move activity down"
                              title="Reorder down"
                              disabled={actIdx === dayData.activities.length - 1}
                              className={cn("h-9 text-muted-foreground hover:text-primary rounded-lg inline-flex coarse:h-11 coarse:w-11", agencyEditing ? "w-auto gap-1 px-2 coarse:w-auto" : "w-9 sm:h-8 sm:w-8")}
                              onClick={() => applyReorder(actualDayIndex, actIdx, actIdx + 1)}
                            >
                              <ChevronDown className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                              {agencyEditing && <span>Move down</span>}
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Edit activity details"
                              title="Edit details"
                              className="h-9 w-9 sm:h-8 sm:w-8 text-muted-foreground hover:text-primary rounded-lg coarse:h-11 coarse:w-11"
                              onClick={() =>
                                setEditorTarget({ dayIndex: actualDayIndex, actIndex: actIdx })
                              }
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Rename activity"
                              title="Rename"
                              className="h-9 w-9 sm:h-8 sm:w-8 text-muted-foreground hover:text-primary rounded-lg coarse:h-11 coarse:w-11"
                              onClick={() =>
                                handleStartEdit(actualDayIndex, actIdx, actTitle)
                              }
                            >
                              <Edit2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                            </Button>
                            {/* Delete stays apart from rename: one more tap of
                                distance between editing a title and losing it. */}
                            <span
                              aria-hidden="true"
                              className="mx-0.5 h-5 w-px shrink-0 bg-border/70"
                            />
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label="Delete activity"
                              title="Delete activity"
                              className="h-9 w-9 sm:h-8 sm:w-8 text-muted-foreground hover:text-destructive rounded-lg ml-auto sm:ml-0 coarse:h-11 coarse:w-11"
                              onClick={() =>
                                setDeleteTarget({
                                  dayIndex: actualDayIndex,
                                  actIndex: actIdx,
                                  day: dayData.day,
                                  title: actTitle,
                                })
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                            </Button>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                    </React.Fragment>
                  );
                })}

                {/* Add Custom Activity for Day */}
                {canEdit && (
                  <div>
                    {activeNewDay === actualDayIndex ? (
                      <div className="flex items-center gap-2 p-3 bg-muted/40 rounded-2xl border border-dashed border-primary/40">
                        <Input
                          placeholder="e.g. Visit local sunset viewpoint or cafe..."
                          aria-label={`Activity for Day ${dayData.day}`}
                          value={newActivityText}
                          onChange={(e) => setNewActivityText(e.target.value)}
                          className="h-8 text-xs bg-card"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleAddActivity(actualDayIndex);
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="hero"
                          className="h-8 px-3 text-xs font-bold gap-1"
                          onClick={() => handleAddActivity(actualDayIndex)}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-8 px-2 text-xs"
                          onClick={() => {
                            setActiveNewDay(null);
                            setNewActivityText("");
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveNewDay(actualDayIndex)}
                        className="text-xs text-primary hover:text-primary/90 hover:bg-primary/5 rounded-xl gap-1.5 h-8 font-semibold"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{agencyEditing ? 'Add activity' : `Add custom activity to Day ${dayData.day}`}</span>
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {agencyEditing && canEdit && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setDayEntry({ day: dayData.day, kind: "stay", value: "" })}>Add stay</Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setDayEntry({ day: dayData.day, kind: "note", value: "" })}>Add notes</Button>
                  {dayEntry?.day === dayData.day && (
                    <form className="flex w-full flex-wrap items-center gap-2" onSubmit={(event) => {
                      event.preventDefault();
                      saveDayEntry();
                    }}>
                      <Input
                        autoFocus
                        className="min-w-40 flex-1"
                        aria-label={dayEntry.kind === "stay" ? "Stay name" : "Day note"}
                        placeholder={dayEntry.kind === "stay" ? "Stay name" : "Day note"}
                        value={dayEntry.value}
                        onChange={(event) => setDayEntry({ ...dayEntry, value: event.target.value })}
                      />
                      <Button type="submit" size="sm" disabled={!dayEntry.value.trim()}>Add</Button>
                      <Button type="button" variant="ghost" size="sm" onClick={() => setDayEntry(null)}>Cancel</Button>
                    </form>
                  )}
                </div>
              )}

              {/* Day Supplementary Grid: Stay, Dining & Transit */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                {/* Stay Card */}
                <div className="p-3.5 rounded-2xl bg-info/10 dark:bg-info/20 border border-info/50 dark:border-info/40 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-info-ink text-xs font-bold uppercase tracking-wider">
                    <Bed className="w-3.5 h-3.5" />
                    <span>Night Stay</span>
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-1">
                    {dayData.stay_recommendations.map((stay, idx) => {
                      const stayName =
                        typeof stay === "object" && stay !== null ? stay.name : String(stay);
                      const stayPrice =
                        typeof stay === "object" && stay !== null ? stay.price_per_night : null;
                      return (
                        <li key={idx} className="font-medium text-foreground/80 leading-relaxed">
                          • {stayName} {stayPrice ? `(${stayPrice})` : ""}
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {/* Food Card */}
                <div className="p-3.5 rounded-2xl bg-warning/10 dark:bg-warning/20 border border-warning/50 dark:border-warning/40 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-warning-ink text-xs font-bold uppercase tracking-wider">
                    <Utensils className="w-3.5 h-3.5" />
                    <span>Food Spots</span>
                  </div>
                  <ul className="text-xs text-muted-foreground space-y-1">
                    {dayData.food_spots.map((spot, idx) => (
                      <li key={idx} className="font-medium text-foreground/80 leading-relaxed">
                        • {typeof spot === "object" && spot !== null ? spot.name : String(spot)}
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Transport Card */}
                <div className="p-3.5 rounded-2xl bg-success/10 dark:bg-success/20 border border-success/50 dark:border-success/40 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-success-ink text-xs font-bold uppercase tracking-wider">
                    <Car className="w-3.5 h-3.5" />
                    <span>Transit Routes</span>
                  </div>
                  <p className="text-xs text-muted-foreground font-medium">
                    {dayData.transport.join(" • ") || "Local cab & walking"}
                  </p>
                </div>
              </div>

              {/* Day Pro-Tip Banner */}
              {dayData.pro_tip && dayData.pro_tip.length > 0 && (
                <div className="p-3.5 rounded-2xl bg-primary/5 border border-primary/20 flex items-start gap-2.5 text-xs">
                  <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-primary">Insider Day Tip: </span>
                    <span className="text-foreground/80 font-medium">
                      {dayData.pro_tip.join(" ")}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Delete confirmation (M7.4) */}
      <ConfirmDestructive
        open={deleteTarget != null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        icon={Trash2}
        title="Remove this activity?"
        description={agencyEditing ? "You can undo this after removing the activity." : "The plan updates immediately. History can restore the previous version."}
        confirmLabel="Remove activity"
        cancelLabel="Keep it"
        detail={
          deleteTarget ? (
            <>
              {deleteTarget.title?.trim() || "This activity"} · Day {deleteTarget.day}
            </>
          ) : null
        }
        onConfirm={() => {
          if (!deleteTarget) return;
          handleDeleteActivity(deleteTarget.dayIndex, deleteTarget.actIndex);
          setDeleteTarget(null);
        }}
      />

      {/* Full-detail Activity Editor Modal */}
      <ActivityEditor
        open={editorTarget != null}
        onOpenChange={(open) => {
          if (!open) setEditorTarget(null);
        }}
        day={editorDayNumber}
        activity={editorActivity}
        tripId={tripId}
        onSave={handleSaveActivityDetails}
      />
    </div>
  );
};
