import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/services/api";
import { useAuth } from "@/context/UserContext";
import type { AgencyDirectoryCard } from "@/types/agency";

interface GroupBrief {
  destination: string;
  durationDays: number | null;
  dateWindow: { start: string | null; end: string | null; flexible: boolean };
  partySize: number;
  travelStyle: string | null;
  excluded: string[];
}

export function GroupHelpDialog({
  open,
  onOpenChange,
  tripId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
}) {
  const { user } = useAuth();
  const [brief, setBrief] = useState<GroupBrief | null>(null);
  const [agencies, setAgencies] = useState<AgencyDirectoryCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [contactName, setContactName] = useState(user?.name ?? "");
  const [contactEmail, setContactEmail] = useState(user?.email ?? "");
  const [note, setNote] = useState("");
  const [includeDates, setIncludeDates] = useState(true);
  const [includePartySize, setIncludePartySize] = useState(true);
  const [confirmShare, setConfirmShare] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sentCount, setSentCount] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSentCount(null);
    setConfirmShare(false);
    setSubmitError(null);
    setSelectedSlugs([]);
    setContactName(user?.name ?? "");
    setContactEmail(user?.email ?? "");

    Promise.all([
      api.getGroupAgencyBrief(tripId),
      api.getAgencies({ limit: 24 }),
    ])
      .then(([briefResult, dirResult]) => {
        if (cancelled) return;
        setBrief(briefResult.brief);
        setAgencies(dirResult.agencies ?? []);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : "Could not load the brief preview or partner directory."
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, tripId, user?.name, user?.email]);

  const toggleAgency = (slug: string) => {
    setSelectedSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((item) => item !== slug);
      if (prev.length >= 3) {
        toast.info("You can send a brief to up to 3 agencies at a time.");
        return prev;
      }
      return [...prev, slug];
    });
  };

  const handleSend = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!brief || submitting) return;
    setSubmitError(null);

    if (selectedSlugs.length === 0) {
      setSubmitError("Select at least one agency to send your brief to.");
      return;
    }
    if (!contactName.trim() || !contactEmail.trim()) {
      setSubmitError("Enter your name and email so the agency can reply to you.");
      return;
    }
    if (!confirmShare) {
      setSubmitError("Confirm that you want to share this minimal brief first.");
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.sendGroupHelpRequest(tripId, {
        confirmShare: true,
        agencySlugs: selectedSlugs,
        contactName: contactName.trim(),
        contactEmail: contactEmail.trim(),
        ...(note.trim() ? { note: note.trim() } : {}),
        includeDates,
        includePartySize,
      });
      setSentCount(result.sent.length);
      toast.success(
        `Brief sent to ${result.sent.length} ${result.sent.length === 1 ? "agency" : "agencies"}.`
      );
      if (result.failed.length > 0) {
        toast.warning(`${result.failed.length} agency request(s) could not be delivered.`);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not send your help request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto rounded-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Request help from a partner agency</DialogTitle>
          <DialogDescription>
            Preview the minimal brief first. Nothing is sent until you choose agencies and confirm below.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            Preparing minimal brief…
          </div>
        ) : loadError || !brief ? (
          <p className="rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-xs text-destructive">
            {loadError || "Brief unavailable."}
          </p>
        ) : sentCount !== null ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-3 rounded-2xl border border-success/30 bg-success/10 p-4 text-sm text-success-ink">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">
                  Sent to {sentCount} {sentCount === 1 ? "agency" : "agencies"}
                </p>
                <p className="mt-1 text-xs leading-5">
                  Replies and proposals appear privately in your Enquiries and Proposals threads. Share back only what you choose with the group.
                </p>
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to="/enquiries">Open Enquiries</Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/proposals">Open Proposals</Link>
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-4">
            <div className="space-y-2 rounded-2xl border border-border bg-muted/40 p-3.5 text-xs">
              <p className="font-semibold text-foreground">Minimal brief preview</p>
              <ul className="space-y-1 text-muted-foreground">
                <li>
                  <strong className="text-foreground">Destination:</strong> {brief.destination}
                </li>
                {brief.durationDays ? (
                  <li>
                    <strong className="text-foreground">Length:</strong> {brief.durationDays}{" "}
                    {brief.durationDays === 1 ? "day" : "days"}
                  </li>
                ) : null}
                {includePartySize ? (
                  <li>
                    <strong className="text-foreground">Group size:</strong> ~{brief.partySize}{" "}
                    {brief.partySize === 1 ? "traveller" : "travellers"}
                  </li>
                ) : null}
                {includeDates && brief.dateWindow.start && brief.dateWindow.end ? (
                  <li>
                    <strong className="text-foreground">Dates:</strong> {brief.dateWindow.start} to{" "}
                    {brief.dateWindow.end}
                  </li>
                ) : (
                  <li>
                    <strong className="text-foreground">Dates:</strong> Flexible
                  </li>
                )}
              </ul>
              <p className="flex items-start gap-1.5 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                Stays private: member roster, other contacts, chat history, and exact day-by-day logistics are never shared.
              </p>
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={includeDates}
                  onCheckedChange={(v) => setIncludeDates(v === true)}
                />
                Include rough dates
              </label>
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={includePartySize}
                  onCheckedChange={(v) => setIncludePartySize(v === true)}
                />
                Include group size
              </label>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">
                Choose agencies ({selectedSlugs.length}/3)
              </Label>
              {agencies.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No published partner agencies are listed in the directory right now.{" "}
                  <Link to="/agencies" className="font-semibold text-primary hover:underline">
                    Browse directory
                  </Link>
                </p>
              ) : (
                <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-border p-2">
                  {agencies.map((agency) => {
                    const checked = selectedSlugs.includes(agency.slug);
                    return (
                      <label
                        key={agency.slug}
                        className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-muted/60"
                      >
                        <span className="flex items-center gap-2">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleAgency(agency.slug)}
                          />
                          <span className="font-medium text-foreground">{agency.name}</span>
                        </span>
                        {agency.baseCity ? (
                          <span className="text-muted-foreground">{agency.baseCity}</span>
                        ) : null}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="help-name" className="text-xs font-semibold">
                  Your reply name
                </Label>
                <Input
                  id="help-name"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  maxLength={80}
                  disabled={submitting}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="help-email" className="text-xs font-semibold">
                  Your reply email
                </Label>
                <Input
                  id="help-email"
                  type="email"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  maxLength={160}
                  disabled={submitting}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="help-note" className="text-xs font-semibold">
                What do you need help with? (optional)
              </Label>
              <Textarea
                id="help-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={800}
                placeholder="e.g. Stays, local transport, or a guided weekend option."
                className="min-h-[72px] resize-none text-xs"
                disabled={submitting}
              />
            </div>

            <label className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
              <Checkbox
                checked={confirmShare}
                onCheckedChange={(v) => setConfirmShare(v === true)}
                className="mt-0.5"
              />
              I confirm sending this minimal brief to the selected agencies. They will not gain access to our group membership, chat, or private itinerary.
            </label>

            {submitError ? (
              <p role="alert" className="text-xs font-semibold text-destructive">
                {submitError}
              </p>
            ) : null}

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !confirmShare || selectedSlugs.length === 0}>
                {submitting ? "Sending…" : "Send enquiry"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
