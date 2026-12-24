import React, { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { AlertCircle, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/services/api";
import { useAuth } from "@/context/UserContext";
import { toIdea, type IdeaForm } from "@/lib/fellowshipDraft";
import type { Trip } from "@/types/trip";

export function PrivatePlanRecruitmentDialog({
  open,
  onOpenChange,
  trip,
  capacityLimit,
  recruitmentEnabled,
  onEnabled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trip: Trip;
  capacityLimit: number;
  recruitmentEnabled: boolean;
  onEnabled: (updated: Trip) => void;
}) {
  const { user } = useAuth();
  const memberCount = trip.members?.length ?? 1;
  const maxCapacity = Math.max(memberCount, Math.min(8, capacityLimit || 8));
  const defaultMonth = trip.startDate ? String(trip.startDate).slice(0, 7) : "";

  const [form, setForm] = useState<IdeaForm>(() => ({
    title: trip.title || trip.tripDetails?.trip_title || "",
    destination: "",
    introduction: "",
    month: defaultMonth,
    origin: "",
    min: "",
    max: "",
    currency: "INR",
    pace: "",
    capacity: String(Math.min(maxCapacity, Math.max(memberCount + 1, 2))),
    interests: "",
    languages: "",
    flexibleDetails: "",
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isGalleryPublished = trip.visibility === "public" || Boolean(trip.publishedAt);
  const hasShareLink = Boolean(trip.isPublic || trip.shareId || trip.visibility === "unlisted");
  const isInvalidStatus = trip.status !== "draft" && trip.status !== "planned";
  const blocker = isGalleryPublished
    ? "This trip is published in the public gallery. Unpublish it before recruiting as a fellowship."
    : hasShareLink
      ? "This trip has an active share link. Revoke the share link before opening fellowship recruitment so the itinerary stays private."
      : isInvalidStatus
        ? "Only draft or planned trips can open recruitment."
        : memberCount >= maxCapacity
          ? "This trip has already reached the maximum group size."
          : null;

  const submit = async (publishNow: boolean) => {
    if (busy || blocker) return;
    if (!trip.rev) {
      setError("Reload this trip before opening recruitment.");
      return;
    }
    if (publishNow && !user?.handle) {
      setError("Claim a traveller handle in your profile before publishing.");
      return;
    }

    let idea;
    try {
      idea = toIdea(form, maxCapacity);
      if (idea.capacity < memberCount) {
        throw new Error(`Group size must be at least ${memberCount} to include current members.`);
      }
    } catch (validationError) {
      setError(
        validationError instanceof Error
          ? validationError.message
          : "Check the invitation fields and try again."
      );
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const updated = await api.enablePlanRecruitment(trip._id, {
        baseRev: trip.rev,
        idea,
        open: publishNow,
      });
      toast.success(
        publishNow
          ? "Fellowship invitation published. Your itinerary remains private."
          : "Invitation draft saved privately."
      );
      onEnabled(updated);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : "Could not enable recruitment for this plan."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl font-bold tracking-tight">
            Invite fellow travellers to this plan
          </DialogTitle>
          <DialogDescription>
            Opt-in only. Your itinerary, exact dates, expenses, and member roster stay
            private—strangers only see the invitation below.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Current access &amp; occupancy
            </p>
            <p className="text-muted-foreground">
              {memberCount} {memberCount === 1 ? "member" : "members"} currently have access ·
              Visibility: <span className="font-medium text-foreground">{trip.visibility ?? "private"}</span> ·
              Status: <span className="font-medium text-foreground">{trip.status ?? "planned"}</span>
            </p>
            <p className="flex items-start gap-1.5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                Copying or duplicating this trip never inherits recruitment settings or members.
              </span>
            </p>
          </div>

          {blocker ? (
            <div role="alert" className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning-ink" aria-hidden="true" />
              <p>{blocker}</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="recruit-destination">Destination or theme (shown publicly)</Label>
                <Input
                  id="recruit-destination"
                  maxLength={100}
                  value={form.destination}
                  placeholder="e.g. Gokarna coastal weekend"
                  onChange={(e) => setForm((prev) => ({ ...prev, destination: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="recruit-intro">Short invitation (no phone numbers or exact meeting points)</Label>
                <Textarea
                  id="recruit-intro"
                  rows={3}
                  maxLength={600}
                  value={form.introduction}
                  placeholder="Share the vibe, pace, and who you’d love to travel with."
                  onChange={(e) => setForm((prev) => ({ ...prev, introduction: e.target.value }))}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="recruit-month">Rough month (optional)</Label>
                  <Input
                    id="recruit-month"
                    type="month"
                    value={form.month}
                    onChange={(e) => setForm((prev) => ({ ...prev, month: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="recruit-capacity">
                    Total group size ({memberCount}–{maxCapacity})
                  </Label>
                  <Input
                    id="recruit-capacity"
                    type="number"
                    min={memberCount}
                    max={maxCapacity}
                    value={form.capacity}
                    onChange={(e) => setForm((prev) => ({ ...prev, capacity: e.target.value }))}
                  />
                </div>
              </div>

              {!user?.handle && (
                <p className="text-xs text-muted-foreground">
                  To publish publicly, first{" "}
                  <Link className="underline text-primary" to="/profile">
                    choose a traveller handle
                  </Link>
                  .
                </p>
              )}

              {error && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {error}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void submit(false)}>
                  Save invitation privately
                </Button>
                {recruitmentEnabled && (
                  <Button disabled={busy || !user?.handle} onClick={() => void submit(true)}>
                    {busy ? "Publishing…" : "Publish invitation"}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
