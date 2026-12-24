import React, { useMemo, useRef, useState } from "react";
import { workspaceLink } from "@/lib/fellowshipWorkspace";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/services/api";
import { isRevConflict } from "@/lib/conflicts";
import { formatPace } from "@/lib/format";
import { AiPlanPreview } from "./AiPlanPreview";
import {
  buildEmptyDays,
  prefillManualPlan,
  toManualPlanPayload,
  type ManualPlanFormValues,
  type ManualPlanPayload,
} from "@/lib/manualPlan";
import type { TravelPace, Trip } from "@/types/trip";

const createAttemptId = (): string => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `plan_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

export function ManualPlanForm({
  trip,
  onReload,
}: {
  trip: Trip;
  onReload: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const initial = useMemo(() => prefillManualPlan(trip), [trip]);
  const [values, setValues] = useState<ManualPlanFormValues>(initial);
  const [uiMode, setUiMode] = useState<"blank" | "draft" | "ai">(initial.mode);
  const [baseRev, setBaseRev] = useState<number>(trip.rev ?? 1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const attemptRef = useRef<{ signature: string; id: string } | null>(null);

  const memberCount = trip.members?.length ?? 1;
  const currency = trip.fellowship?.budget?.currency ?? "INR";

  const updateField = <K extends keyof ManualPlanFormValues>(
    key: K,
    value: ManualPlanFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setError(null);
  };

  const addDay = () => {
    if (values.days.length >= 30) return;
    setValues((prev) => ({
      ...prev,
      days: [
        ...prev.days,
        {
          id: `day-${Date.now()}-${prev.days.length + 1}`,
          title: `Day ${prev.days.length + 1}`,
          activitiesText: "",
        },
      ],
    }));
  };

  const removeDay = (index: number) => {
    setValues((prev) => ({
      ...prev,
      days: prev.days.filter((_, idx) => idx !== index),
    }));
  };

  const syncDaysToDates = (start: string, end: string) => {
    if (!start || !end || end < start) return;
    const span = Math.min(30, Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1);
    setValues((prev) => {
      if (prev.days.some((d) => d.activitiesText.trim())) return prev;
      return { ...prev, days: buildEmptyDays(span) };
    });
  };

  const handleReviewLatest = async () => {
    setError(null);
    setConflict(false);
    attemptRef.current = null;
    await onReload();
  };

  const applyPayload = async (payload: ManualPlanPayload) => {
    setSubmitting(true);
    setError(null);
    setConflict(false);
    try {
      const saved = await api.applyManualPlan(
        trip._id,
        payload,
        Boolean(trip.isIdeaDraft)
      );
      attemptRef.current = null;
      setBaseRev(saved.rev ?? baseRev + 1);
      void client.invalidateQueries({ queryKey: ["chat-membership"] });
      toast.success("Plan saved to your group.");
      navigate(trip.fellowship ? workspaceLink(saved._id, "itinerary") : "/dashboard", {
        replace: true,
        state: { ideaId: saved._id, tripId: saved._id },
      });
    } catch (err) {
      if (isRevConflict(err)) {
        setConflict(true);
        setError(
          "This trip was updated while you were planning. Review the latest version before saving."
        );
      } else {
        setError(
          err instanceof Error && err.message
            ? err.message
            : "Could not save your plan. Please try again."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || uiMode === "ai") return;
    setError(null);
    setConflict(false);

    let payload;
    try {
      const signature = JSON.stringify({ values, baseRev });
      if (!attemptRef.current || attemptRef.current.signature !== signature) {
        attemptRef.current = { signature, id: createAttemptId() };
      }
      payload = toManualPlanPayload(values, baseRev, attemptRef.current.id);
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : "Check the plan fields and try again."
      );
      return;
    }

    await applyPayload(payload);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="gap-2 px-0 text-muted-foreground hover:text-foreground"
          onClick={() => navigate("/dashboard", { state: { ideaId: trip._id } })}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to {trip.title || "group"}
        </Button>
        <p className="text-xs font-semibold tracking-wide text-primary">
          Same group · {memberCount} {memberCount === 1 ? "traveller" : "travellers"}
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          Create manual itinerary
        </h1>
        <p className="text-sm text-muted-foreground">
          This updates the existing trip directly. Members, group chat, decisions,
          recruitment settings, and private visibility stay unchanged.
        </p>
      </div>

      {conflict && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning-ink" aria-hidden="true" />
            <p className="text-foreground">{error}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void handleReviewLatest()}>
            Review latest version
          </Button>
        </div>
      )}

      <Card className="rounded-2xl border border-border bg-card shadow-sm">
        <CardContent className="p-5 sm:p-7">
          <form onSubmit={handleSubmit} className="space-y-6">
            <fieldset disabled={submitting} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="manual-plan-title">Plan title</Label>
                <Input
                  id="manual-plan-title"
                  required
                  maxLength={120}
                  value={values.title}
                  onChange={(e) => updateField("title", e.target.value)}
                />
                {values.destination && (
                  <p className="text-xs text-muted-foreground">
                    Destination from fellowship: {values.destination}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="manual-plan-start">Start date (optional)</Label>
                  <Input
                    id="manual-plan-start"
                    type="date"
                    value={values.startDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      updateField("startDate", next);
                      syncDaysToDates(next, values.endDate);
                    }}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="manual-plan-end">End date (optional)</Label>
                  <Input
                    id="manual-plan-end"
                    type="date"
                    value={values.endDate}
                    onChange={(e) => {
                      const next = e.target.value;
                      updateField("endDate", next);
                      syncDaysToDates(values.startDate, next);
                    }}
                  />
                </div>
              </div>
              {trip.confirmedDatePolls?.length ? (
                <p className="text-xs text-muted-foreground">
                  Prefilled from your group’s agreed dates. Changing dates updates the
                  invitation month without exposing exact dates publicly.
                </p>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="manual-plan-budget">
                    Budget per person ({currency}, optional)
                  </Label>
                  <Input
                    id="manual-plan-budget"
                    type="number"
                    min={0}
                    max={100000000}
                    placeholder="Leave blank if undecided"
                    value={values.budgetPerPerson}
                    onChange={(e) => updateField("budgetPerPerson", e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="manual-plan-pace">Pace</Label>
                  <select
                    id="manual-plan-pace"
                    value={values.pace}
                    onChange={(e) => updateField("pace", e.target.value as TravelPace)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {(["relaxed", "balanced", "packed"] as const).map((pace) => (
                      <option key={pace} value={pace}>
                        {formatPace(pace)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <fieldset className="space-y-3">
                <legend className="text-sm font-medium text-foreground">
                  How would you like to start?
                </legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input
                      type="radio"
                      name="manual-plan-mode"
                      value="blank"
                      checked={uiMode === "blank"}
                      onChange={() => {
                        setUiMode("blank");
                        updateField("mode", "blank");
                      }}
                      className="mt-1"
                    />
                    <span>
                      <span className="block text-sm font-semibold">Start blank</span>
                      <span className="block text-xs text-muted-foreground">
                        Open the itinerary with no invented days. Add days whenever ready.
                      </span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input
                      type="radio"
                      name="manual-plan-mode"
                      value="draft"
                      checked={uiMode === "draft"}
                      onChange={() => {
                        setUiMode("draft");
                        updateField("mode", "draft");
                      }}
                      className="mt-1"
                    />
                    <span>
                      <span className="block text-sm font-semibold">Outline days now</span>
                      <span className="block text-xs text-muted-foreground">
                        Add day titles and rough activities before saving.
                      </span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-4 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                    <input
                      type="radio"
                      name="manual-plan-mode"
                      value="ai"
                      checked={uiMode === "ai"}
                      onChange={() => setUiMode("ai")}
                      className="mt-1"
                    />
                    <span>
                      <span className="block text-sm font-semibold">Preview AI suggestion</span>
                      <span className="block text-xs text-muted-foreground">
                        Optional draft from selected inputs only. Review before applying.
                      </span>
                    </span>
                  </label>
                </div>
              </fieldset>

              {uiMode === "ai" && (
                <AiPlanPreview
                  trip={trip}
                  values={values}
                  baseRev={baseRev}
                  conflict={conflict}
                  disabled={submitting}
                  onApply={applyPayload}
                />
              )}

              {uiMode === "draft" && (
                <div className="space-y-4 rounded-xl border border-border/80 bg-muted/20 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold">Days ({values.days.length})</h2>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={values.days.length >= 30}
                      onClick={addDay}
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Add day
                    </Button>
                  </div>
                  {values.days.map((day, index) => (
                    <div key={day.id} className="space-y-2 rounded-lg border border-border bg-card p-3">
                      <div className="flex items-center gap-2">
                        <Label htmlFor={`day-title-${day.id}`} className="sr-only">
                          Day {index + 1} title
                        </Label>
                        <Input
                          id={`day-title-${day.id}`}
                          value={day.title}
                          maxLength={120}
                          placeholder={`Day ${index + 1}`}
                          onChange={(e) => {
                            const next = e.target.value;
                            setValues((prev) => ({
                              ...prev,
                              days: prev.days.map((item, idx) =>
                                idx === index ? { ...item, title: next } : item
                              ),
                            }));
                          }}
                        />
                        {values.days.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove day ${index + 1}`}
                            onClick={() => removeDay(index)}
                          >
                            <Trash2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                          </Button>
                        )}
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`day-activities-${day.id}`} className="text-xs text-muted-foreground">
                          Activities (one per line, optional)
                        </Label>
                        <Textarea
                          id={`day-activities-${day.id}`}
                          rows={3}
                          value={day.activitiesText}
                          placeholder={"Arrive and check in\nEasy sunset walk"}
                          onChange={(e) => {
                            const next = e.target.value;
                            setValues((prev) => ({
                              ...prev,
                              days: prev.days.map((item, idx) =>
                                idx === index ? { ...item, activitiesText: next } : item
                              ),
                            }));
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {error && !conflict && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {error}
                </p>
              )}

              {uiMode !== "ai" && (
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={submitting || conflict}>
                  {submitting
                    ? "Saving plan…"
                    : uiMode === "blank"
                      ? "Save blank plan"
                      : "Save manual itinerary"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={submitting}
                  onClick={() => navigate("/dashboard", { state: { ideaId: trip._id } })}
                >
                  Cancel
                </Button>
              </div>
              )}
              <p className="text-xs text-muted-foreground">
                Revision {baseRev} · Starting a plan does not close recruitment or publish
                the itinerary.
              </p>
            </fieldset>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
