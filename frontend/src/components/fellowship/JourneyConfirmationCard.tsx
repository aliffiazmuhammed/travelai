import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/services/api";

export function JourneyConfirmationCard({
  tripId,
  isOwner,
}: {
  tripId: string;
  isOwner: boolean;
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
    } catch (err: any) {
      toast.error(err.message || "Could not save your confirmation.");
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
      toast.success("Created a fresh private draft with no inherited members or balances.");
      navigate("/dashboard", { state: { ideaId: res.id } });
    } catch (err: any) {
      toast.error(err.message || "Could not start a repeat idea.");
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
        {isOwner && (
          <Button size="sm" variant="outline" disabled={repeating} onClick={() => void repeat()}>
            {repeating ? "Creating…" : "Plan a fresh repeat idea"}
          </Button>
        )}
      </div>
    </section>
  );
}
