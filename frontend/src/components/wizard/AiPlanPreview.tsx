import React, { useRef, useState } from "react";
import { AlertCircle, Check, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/services/api";
import {
  proposalToManualPlanPayload,
  type AiProposal,
  type AiProposalRequestInput,
  type ManualPlanFormValues,
  type ManualPlanPayload,
} from "@/lib/manualPlan";
import type { Trip } from "@/types/trip";

const INTEREST_OPTIONS = [
  "Adventure",
  "Culture",
  "Relaxation",
  "Food",
  "Nature",
  "Photography",
  "Shopping",
];

const createAttemptId = (): string => {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `ai_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

function defaultDays(startDate: string, endDate: string): number {
  if (startDate && endDate && endDate >= startDate) {
    const span = Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86_400_000) + 1;
    return Math.min(30, Math.max(1, span));
  }
  return 2;
}

export function AiPlanPreview({
  trip,
  values,
  baseRev,
  conflict,
  disabled,
  onApply,
}: {
  trip: Trip;
  values: ManualPlanFormValues;
  baseRev: number;
  conflict: boolean;
  disabled: boolean;
  onApply: (payload: ManualPlanPayload) => Promise<void>;
}) {
  const [destination, setDestination] = useState(
    values.destination || values.title || ""
  );
  const [days, setDays] = useState(() => defaultDays(values.startDate, values.endDate));
  const [includeDates, setIncludeDates] = useState(Boolean(values.startDate && values.endDate));
  const [includeBudget, setIncludeBudget] = useState(Boolean(values.budgetPerPerson.trim()));
  const [interests, setInterests] = useState<string[]>(["Culture", "Food", "Nature"]);
  const [dietaryText, setDietaryText] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<AiProposal | null>(null);
  const [lastRequest, setLastRequest] = useState<AiProposalRequestInput | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const submittingRef = useRef(false);
  const applyAttemptRef = useRef<{ signature: string; id: string } | null>(null);

  const toggleInterest = (interest: string) => {
    setInterests((prev) =>
      prev.includes(interest) ? prev.filter((item) => item !== interest) : [...prev, interest]
    );
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    submittingRef.current = false;
    setGenerating(false);
    setError(null);
  };

  const handleGenerate = async () => {
    if (submittingRef.current || generating || disabled) return;
    if (!destination.trim()) {
      setError("Enter a destination before generating a preview.");
      return;
    }
    if (interests.length === 0) {
      setError("Select at least one interest.");
      return;
    }
    const clampedDays = Math.min(30, Math.max(1, Math.round(days)));
    const parsedBudget =
      includeBudget && values.budgetPerPerson.trim()
        ? Number(values.budgetPerPerson.trim())
        : null;
    if (
      parsedBudget !== null &&
      (!Number.isFinite(parsedBudget) || parsedBudget < 1 || parsedBudget > 100_000_000)
    ) {
      setError("Enter a positive budget per person, or uncheck Include budget.");
      return;
    }

    const dietary = dietaryText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 10);

    const request: AiProposalRequestInput = {
      destination: destination.trim().slice(0, 120),
      days: clampedDays,
      startDate: includeDates && values.startDate && values.endDate ? values.startDate : null,
      endDate: includeDates && values.startDate && values.endDate ? values.endDate : null,
      budgetPerPerson: parsedBudget !== null ? Math.round(parsedBudget) : null,
      interests,
      pace: values.pace,
      ...(dietary.length > 0 ? { dietary } : {}),
      attemptId: createAttemptId(),
    };

    const controller = new AbortController();
    abortRef.current = controller;
    submittingRef.current = true;
    setGenerating(true);
    setError(null);
    setProposal(null);
    applyAttemptRef.current = null;

    try {
      const response = await api.previewAiPlan(trip._id, request, {
        idea: Boolean(trip.isIdeaDraft),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setProposal(response.proposal);
      setLastRequest(request);
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not generate an AI proposal right now. Your group data was not changed."
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      submittingRef.current = false;
      setGenerating(false);
    }
  };

  const handleAccept = async () => {
    if (!proposal || !lastRequest || disabled || conflict) return;
    const signature = JSON.stringify({ title: proposal.title, days: proposal.days, baseRev });
    if (!applyAttemptRef.current || applyAttemptRef.current.signature !== signature) {
      applyAttemptRef.current = { signature, id: createAttemptId() };
    }
    const payload = proposalToManualPlanPayload(
      proposal,
      lastRequest,
      baseRev,
      applyAttemptRef.current.id
    );
    await onApply(payload);
  };

  return (
    <div className="space-y-5 rounded-xl border border-border/80 bg-muted/20 p-4">
      <div className="flex items-start gap-2.5 text-xs text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          Only the planning inputs you select below are sent to AI. Private group chat,
          contact details, member emails, and application notes are excluded. Nothing is
          saved until you accept the preview.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="ai-preview-destination">Destination</Label>
          <Input
            id="ai-preview-destination"
            maxLength={120}
            value={destination}
            disabled={generating || disabled}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="e.g. Coorg, Karnataka"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="ai-preview-days">Days</Label>
          <Input
            id="ai-preview-days"
            type="number"
            min={1}
            max={30}
            value={days}
            disabled={generating || disabled}
            onChange={(e) => setDays(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-sm">
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={includeDates}
            disabled={generating || disabled || !values.startDate || !values.endDate}
            onChange={(e) => setIncludeDates(e.target.checked)}
          />
          <span>
            Include dates{" "}
            {values.startDate && values.endDate
              ? `(${values.startDate} to ${values.endDate})`
              : "(set above first)"}
          </span>
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={includeBudget}
            disabled={generating || disabled || !values.budgetPerPerson.trim()}
            onChange={(e) => setIncludeBudget(e.target.checked)}
          />
          <span>
            Include budget{" "}
            {values.budgetPerPerson.trim()
              ? `(₹${values.budgetPerPerson.trim()} pp)`
              : "(blank = flexible)"}
          </span>
        </label>
      </div>

      <fieldset className="space-y-2" disabled={generating || disabled}>
        <legend className="text-sm font-medium">Interests</legend>
        <div className="flex flex-wrap gap-2">
          {INTEREST_OPTIONS.map((interest) => {
            const selected = interests.includes(interest);
            return (
              <button
                key={interest}
                type="button"
                aria-pressed={selected}
                onClick={() => toggleInterest(interest)}
                className={
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors " +
                  (selected
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-background text-muted-foreground hover:text-foreground")
                }
              >
                {interest}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="ai-preview-dietary">Dietary notes (optional, comma-separated)</Label>
        <Input
          id="ai-preview-dietary"
          value={dietaryText}
          disabled={generating || disabled}
          placeholder="e.g. Vegetarian, nut allergy"
          onChange={(e) => setDietaryText(e.target.value)}
        />
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {generating ? (
          <>
            <Button type="button" disabled>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              Generating preview…
            </Button>
            <Button type="button" variant="outline" onClick={handleCancel}>
              Cancel
            </Button>
          </>
        ) : (
          <Button type="button" disabled={disabled} onClick={() => void handleGenerate()}>
            <Sparkles className="mr-2 h-4 w-4" aria-hidden="true" />
            {proposal ? "Regenerate preview" : "Generate AI preview"}
          </Button>
        )}
      </div>

      {proposal && (
        <section
          aria-label="AI itinerary preview"
          className="space-y-4 rounded-xl border border-primary/30 bg-card p-4"
        >
          <div className="space-y-1">
            <p className="text-xs font-medium text-primary">
              Preview only · Not saved to your group yet
            </p>
            <h2 className="font-display text-xl font-semibold">{proposal.title}</h2>
            <p className="text-xs text-muted-foreground">
              {proposal.durationDays} {proposal.durationDays === 1 ? "day" : "days"}
              {proposal.budgetPerPerson
                ? ` · Approx. ₹${proposal.budgetPerPerson.toLocaleString("en-IN")} per person`
                : " · Flexible budget"}
              {proposal.season ? ` · ${proposal.season}` : ""}
            </p>
          </div>

          {proposal.highlights.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {proposal.highlights.map((highlight, idx) => (
                <span
                  key={idx}
                  className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-foreground/80"
                >
                  {highlight}
                </span>
              ))}
            </div>
          )}

          <div className="space-y-3">
            {proposal.days.map((day, idx) => (
              <div key={idx} className="space-y-1.5 rounded-lg border border-border bg-background p-3">
                <h3 className="text-sm font-semibold">
                  Day {idx + 1}: {day.title}
                </h3>
                {day.activities.length > 0 ? (
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {day.activities.map((activity, actIdx) => (
                      <li key={actIdx}>
                        <span className="font-medium text-foreground">{activity.title}</span>
                        {activity.time ? ` · ${activity.time}` : ""}
                        {activity.location_name ? ` (${activity.location_name})` : ""}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">Open day</p>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              disabled={disabled || conflict}
              onClick={() => void handleAccept()}
            >
              <Check className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Apply to this trip
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                setProposal(null);
                setLastRequest(null);
                applyAttemptRef.current = null;
              }}
            >
              <X className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Discard preview
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
