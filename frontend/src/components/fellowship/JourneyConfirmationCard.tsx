import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/services/api";

export function JourneyConfirmationCard({
  tripId,
  isOwner,
  isFellowship,
  canCreate,
}: {
  tripId: string;
  isOwner: boolean;
  isFellowship: boolean;
  canCreate: boolean;
}) {
  const navigate = useNavigate();
  const [confirmed, setConfirmed] = useState<boolean>(true);
  const [note, setNote] = useState("");
  const [savedCount, setSavedCount] = useState<number>(0);
  const [hasMine, setHasMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [repeating, setRepeating] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getJourneyConfirmation(tripId)
      .then((res) => {
        if (!active) return;
        setSavedCount(res.confirmedCount);
        if (res.mine) {
          setHasMine(true);
          setConfirmed(res.mine.confirmed);
          setNote(res.mine.note ?? "");
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tripId]);

  const save = async () => {
    setBusy(true);
    try {
      const res = await api.saveJourneyConfirmation(tripId, {
        confirmed,
        note: note.trim() || undefined,
      });
      setSavedCount(res.confirmedCount);
      setHasMine(true);
      toast.success("Saved privately. Only you can see your memory note.");
    } catch (err) {
      toast.error((err instanceof Error && err.message) || "Could not save your confirmation.");
    } finally {
      setBusy(false);
    }
  };

  const repeat = async () => {
    if (repeating) return;
    setRepeating(true);
    try {
      const attempt =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `repeat-${Date.now()}`;
      const res = await api.createRepeatIdea(tripId, attempt);
      toast.success("Your new draft is private. Invite your travel partners when you’re ready.");
      navigate(`/fellowships/${res.id}/edit`);
    } catch (err) {
      toast.error((err instanceof Error && err.message) || "Could not start a repeat idea.");
    } finally {
      setRepeating(false);
    }
  };

  return (
    <section
      aria-label="Private journey record"
      className="space-y-3 rounded-2xl border bg-card p-5"
    >
      <div className="space-y-1">
        <h2 className="font-display text-xl font-semibold">Record this journey privately</h2>
        <p className="text-xs text-muted-foreground">
          Voluntary and private — never turned into a public rating or recap.{" "}
          {savedCount > 0 ? `${savedCount} confirmed so far.` : ""}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={confirmed ? "default" : "outline"}
          aria-pressed={confirmed}
          onClick={() => setConfirmed(true)}
        >
          Yes, I went
        </Button>
        <Button
          size="sm"
          variant={!confirmed ? "default" : "outline"}
          aria-pressed={!confirmed}
          onClick={() => setConfirmed(false)}
        >
          Didn’t go
        </Button>
      </div>
      <Textarea
        value={note}
        maxLength={500}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Private memory (only you can read this)"
      />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => void save()}>
          {busy ? "Saving…" : hasMine ? "Update private record" : "Save private record"}
        </Button>
      </div>
      {(isFellowship || (isOwner && canCreate)) && (
        <div className="space-y-3 border-t pt-4">
          <h3 className="font-display text-xl font-semibold">{isFellowship ? "Travel together again" : "Plan another trip"}</h3>
          <p className="text-sm text-muted-foreground">
            {isFellowship && "Catch up in your group chat and see who’s up for another journey. "}
            {canCreate && "Each new fellowship starts privately. You choose who to invite."}
          </p>
          <div className="flex flex-wrap gap-2">
            {isFellowship && (
              <Button asChild size="sm" variant="outline">
                <Link to={`/fellowships/${tripId}/chat`}>Reconnect in group chat</Link>
              </Button>
            )}
            {canCreate && (isOwner ? (
              <Button size="sm" disabled={repeating} onClick={() => void repeat()}>
                {repeating ? "Creating…" : "Plan a return trip"}
              </Button>
            ) : (
              <Button size="sm" asChild><Link to="/fellowships/new">Start a new fellowship</Link></Button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
