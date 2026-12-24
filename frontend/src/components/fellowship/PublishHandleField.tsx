import { forwardRef } from "react";
import { AtSign, CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { availabilityMessage, type HandleAvailability } from "@/lib/travellerHandle";
import { cn } from "@/lib/utils";

/** Handle prompt on the publish step, for hosts who have not chosen one yet. */
export const PublishHandleField = forwardRef<
  HTMLInputElement,
  {
    value: string;
    onChange: (value: string) => void;
    checking: boolean;
    availability: HandleAvailability | null;
    error: string;
    disabled?: boolean;
  }
>(function PublishHandleField(
  { value, onChange, checking, availability, error, disabled },
  ref,
) {
  const status = !value
    ? null
    : checking
      ? "Checking availability…"
      : availability
        ? availabilityMessage(availability)
        : null;
  const available = !checking && !!availability?.available;
  return (
    <div className="space-y-2 rounded-3xl border bg-card p-5 sm:p-7">
      <Label htmlFor="publish-handle" className="text-sm font-semibold">
        Choose your traveller handle
      </Label>
      <p id="publish-handle-hint" className="text-sm text-muted-foreground">
        Travellers see your handle on the invitation. 3–24 lowercase letters,
        numbers or underscores.
      </p>
      <div className="flex items-center overflow-hidden rounded-xl border border-input bg-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 focus-within:ring-offset-background">
        <span className="grid h-11 w-9 shrink-0 place-items-center text-muted-foreground">
          <AtSign className="h-4 w-4" aria-hidden="true" />
        </span>
        <Input
          ref={ref}
          id="publish-handle"
          name="handle"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          readOnly={disabled}
          maxLength={25}
          placeholder="ada_travels"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error || (availability && !availability.available) ? true : undefined}
          aria-describedby={
            "publish-handle-hint publish-handle-status" +
            (error ? " publish-handle-error" : "")
          }
          className="h-11 border-0 bg-transparent px-2 focus-visible:ring-0 focus-visible:ring-offset-0"
        />
      </div>
      <p
        id="publish-handle-status"
        role="status"
        aria-live="polite"
        className={cn(
          "flex items-start gap-1.5 text-xs font-semibold leading-relaxed",
          checking
            ? "text-muted-foreground"
            : available
              ? "text-foreground"
              : "text-destructive",
        )}
      >
        {status && (checking ? (
          <Loader2 className="mt-px h-3 w-3 shrink-0 animate-spin" aria-hidden="true" />
        ) : available ? (
          <CheckCircle2 className="mt-px h-3 w-3 shrink-0 text-accent-ink" aria-hidden="true" />
        ) : (
          <XCircle className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
        ))}
        {status && <span>{status}</span>}
      </p>
      {error && (
        <p id="publish-handle-error" role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
});
