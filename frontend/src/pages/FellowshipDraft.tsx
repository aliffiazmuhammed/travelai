import Trail from "@/components/Trail";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, LockKeyhole, Users } from "lucide-react";
import Navbar from "@/components/Navbar";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/UserContext";
import { useFellowshipConfig } from "@/hooks/useFellowshipConfig";
import {
  fromSearch,
  readIdeaSession,
  toForm,
  toIdea,
  type IdeaForm,
  type IdeaSession,
} from "@/lib/fellowshipDraft";
import { formatBudget, formatMonth, formatPace } from "@/lib/format";
import { api } from "@/services/api";
import { PublishHandleField } from "@/components/fellowship/PublishHandleField";
import { useHandleAvailability } from "@/hooks/useHandleAvailability";
import {
  handleProblem,
  handleReturnState,
  isHandleRequired,
  normalizeHandle,
  publishFailure,
} from "@/lib/travellerHandle";
import type { Trip } from "@/types/trip";

export default function FellowshipDraft() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const config = useFellowshipConfig();
  const draft = useQuery({
    queryKey: ["idea", user?._id, id],
    enabled: !!id && !!user && !!config.data?.enabled,
    queryFn: () => api.getTrip(id!, true),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const unavailable =
    id &&
    (!draft.data?.isIdeaDraft ||
      draft.data.recruitment === "open" ||
      draft.data.role !== "owner");
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main
        id="main-content"
        className="container mx-auto max-w-5xl px-5 pb-16 pt-28"
      >
        {loading || config.isPending ? (
          <p role="status">Opening your draft…</p>
        ) : config.isError ? (
          <Button onClick={() => config.refetch()}>
            Retry loading fellowship settings
          </Button>
        ) : !config.data.enabled ? (
          <p>
            Fellowship creation is paused.{" "}
            <Link className="underline" to="/">
              Back home
            </Link>
          </p>
        ) : id && draft.isPending ? (
          <p role="status">Loading your idea…</p>
        ) : draft.isError ? (
          <Button onClick={() => draft.refetch()}>
            Retry loading your draft
          </Button>
        ) : unavailable ? (
          <p role="alert">Only the host can edit this idea.</p>
        ) : (
          <IdeaEditor
            key={`${user?._id}:${id}`}
            limit={config.data.capacityLimit}
            recruitment={config.data.recruitment}
            owner={user?._id}
            trip={draft.data}
          />
        )}
      </main>
    </div>
  );
}

const guestKey = "fellowship:guest:new";
const selectStyle =
  "mt-2 h-11 w-full rounded-md border border-input bg-background px-3 text-sm";

function IdeaEditor({
  limit,
  owner,
  trip,
  recruitment,
}: {
  recruitment: boolean;
  limit: number;
  owner?: string;
  trip?: Trip;
}) {
  const client = useQueryClient();
  const { user, updateProfile } = useAuth();
  const [recovery, setRecovery] = useState<{
    id: string;
    message: string;
    needsHandle: boolean;
  } | null>(null);
  const canPublish =
    !!owner &&
    recruitment &&
    !trip?.cancelledAt &&
    trip?.status !== "ongoing" &&
    trip?.status !== "completed";
  const needsHandle = canPublish && !user?.handle;
  const [handle, setHandle] = useState("");
  const [handleError, setHandleError] = useState("");
  const handleInput = useRef<HTMLInputElement>(null);
  const recoveryHeading = useRef<HTMLHeadingElement>(null);
  const chosenHandle = normalizeHandle(handle);
  const handleCheck = useHandleAvailability(needsHandle ? chosenHandle : "");
  const navigate = useNavigate();
  const location = useLocation();
  const key = owner ? `fellowship:${owner}:${trip?._id ?? "new"}` : guestKey;
  const transfer = !!owner && !trip && location.state?.resumeGuest === true;
  const [session, setSession] = useState<IdeaSession>(
    () =>
      (transfer ? readIdeaSession(guestKey) : undefined) ??
      readIdeaSession(key) ?? {
        step: 1,
        values: trip
          ? toForm(limit, trip.title, trip.fellowship)
          : fromSearch(limit, location.search),
        attempt: crypto.randomUUID(),
        baseRev: trip?.rev,
      },
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const busy = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { values, step } = session;
  const stale = !!trip && session.baseRev !== trip.rev;

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(session));
      if (transfer) sessionStorage.removeItem(guestKey);
      setStorageFailed(false);
    } catch {
      setStorageFailed(true);
    }
  }, [session, key, transfer]);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  useEffect(() => {
    if (recovery) recoveryHeading.current?.focus();
  }, [recovery]);

  function failHandle(message: string) {
    setHandleError(message);
    requestAnimationFrame(() => handleInput.current?.focus());
  }

  function field(name: keyof IdeaForm) {
    return {
      value: values[name],
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
        >,
      ) => {
        const value = e.target.value;
        setError("");
        setSession((prev) => ({
          ...prev,
          values: { ...prev.values, [name]: value },
        }));
      },
    };
  }

  async function submit(event: FormEvent, publish = false) {
    event.preventDefault();
    if (busy.current || stale || (publish && (step !== 3 || !canPublish)))
      return;
    try {
      const idea = toIdea(values, limit);
      if (step !== 3) {
        setError("");
        setSession({ ...session, step: step === 1 ? 2 : 3 });
        return;
      }
      if (!owner) {
        sessionStorage.setItem(guestKey, JSON.stringify(session));
        navigate("/auth", {
          state: {
            from: {
              pathname: "/fellowships/new",
              state: { resumeGuest: true },
            },
          },
        });
        return;
      }
      if (publish && needsHandle) {
        const problem = handleProblem(chosenHandle, handleCheck.result);
        if (problem) return failHandle(problem);
        busy.current = true;
        setSaving(true);
        try {
          await updateProfile({ handle: chosenHandle });
        } catch (err) {
          return failHandle(
            (err instanceof Error && err.message) ||
              "We couldn’t save your handle. Please try again.",
          );
        }
      }
      busy.current = true;
      setSaving(true);
      if (trip && !session.baseRev)
        throw new Error("Reopen the draft to check its current version.");
      const saved = await api.saveIdea(
        idea,
        session.attempt,
        trip ? { id: trip._id, baseRev: session.baseRev! } : undefined,
      );
      if (!saved.id)
        throw new Error("Couldn't confirm your save. Please retry.");
      try {
        sessionStorage.removeItem(key);
      } catch {
        /* Server save is authoritative. */
      }
      if (publish) {
        try {
          const result = await api.setRecruitment(saved.id, saved.rev, "open");
          if (result.recruitment !== "open") throw new Error();
          for (const name of [
            "fellowships",
            "invitation",
            "host-introductions",
          ]) {
            void client.invalidateQueries({ queryKey: [name] });
          }
          navigate("/fellowships/" + saved.id, { replace: true });
        } catch (err) {
          setRecovery({
            id: saved.id,
            message: publishFailure(err),
            needsHandle: isHandleRequired(err),
          });
        }
        return;
      }
      navigate("/dashboard", { replace: true, state: { ideaId: saved.id } });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't save this idea. Please try again.",
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  if (recovery)
    return (
      <section className="mx-auto max-w-lg space-y-5">
        <h1
          ref={recoveryHeading}
          tabIndex={-1}
          className="type-page-title text-foreground outline-none"
        >
          Your journey was saved
        </h1>
        <p role="alert">
          {recovery.message}
          {recovery.needsHandle && " Then publish from My journeys."}
        </p>
        <div className="flex flex-wrap gap-3">
          {recovery.needsHandle && (
            <Button asChild>
              <Link to="/profile" state={handleReturnState(recovery.id)}>
                Choose your handle
              </Link>
            </Button>
          )}
          <Button asChild variant={recovery.needsHandle ? "outline" : "default"}>
            <Link to="/dashboard" state={{ ideaId: recovery.id }} replace>
              Check invitation
            </Link>
          </Button>
        </div>
      </section>
    );

  return (
    <div className="mx-auto max-w-2xl">
      <form onSubmit={submit} className="space-y-6">
        <PageHeader
          ref={heading}
          eyebrow={
            <>
              {trip ? "Edit fellowship" : "Start a fellowship"} · {step} of 3
            </>
          }
          title={
            step === 1
              ? "Where to next?"
              : step === 2
                ? "Who’s coming along?"
                : "Review your invitation"
          }
          titleClassName="scroll-mt-28 outline-none"
          headingProps={{ tabIndex: -1 }}
        />
        <ol className="flex gap-2 text-sm" aria-label="Fellowship steps">
          {["Journey", "Group", "Review"].map((label, index) => (
            <li
              key={label}
              aria-current={step === index + 1 ? "step" : undefined}
              className={
                "flex-1 border-t-2 pt-2 " +
                (index < step
                  ? "border-primary font-semibold text-primary"
                  : "text-muted-foreground")
              }
            >
              {label}
            </li>
          ))}
        </ol>
        {step === 3 ? (
          <>
            <section
              aria-label="Invitation preview"
              className="space-y-3 rounded-3xl border bg-card p-5 sm:p-7"
            >
              <div className="partner-preview float-right w-1/4">
                <Trail compact />
              </div>
              <p className="flex items-center gap-2 text-sm font-semibold">
                <LockKeyhole className="size-4" /> Invitation preview
              </p>
              <h2 className="type-section-title break-words">
                {values.title || "Your journey"}
              </h2>
              <p className="break-words text-sm text-muted-foreground">
                {[
                  values.origin && "From " + values.origin,
                  values.destination,
                  values.month ? formatMonth(values.month) : "Flexible dates",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p className="whitespace-pre-wrap break-words">
                {values.introduction || "Your invitation will appear here."}
              </p>
              <p className="flex items-center gap-2">
                <Users className="size-4" /> Up to {values.capacity} travellers
              </p>
              <p>
                {values.min && values.max
                  ? `${formatBudget({
                      min: Number(values.min),
                      max: Number(values.max),
                      currency: values.currency,
                    })} per person`
                  : "Budget undecided"}
              </p>
              <p className="break-words">
                {[formatPace(values.pace), values.interests, values.languages]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {values.flexibleDetails && (
                <p className="break-words">
                  To decide together — {values.flexibleDetails}
                </p>
              )}
            </section>
            <p className="text-sm text-muted-foreground">
              {!owner
                ? "Sign in to save your idea. You’ll return here before anything is published."
                : !canPublish
                  ? "Save your idea in My journeys. Publishing is currently unavailable."
                  : "Publishing lets anyone see your handle, invitation, preferences and group size. Leave out contact details and exact meeting points."}
            </p>
            {needsHandle && (
              <PublishHandleField
                ref={handleInput}
                value={handle}
                onChange={(value) => {
                  setHandle(value);
                  setHandleError("");
                }}
                checking={handleCheck.busy}
                availability={handleCheck.result}
                error={handleError}
                disabled={saving}
              />
            )}
            {canPublish && trip?.recruitment === "paused" && (
              <p className="text-sm">
                Publishing again closes pending introductions.
              </p>
            )}
          </>
        ) : (
          <fieldset
            key={step}
            disabled={saving}
            className="grid min-w-0 gap-5 text-sm font-medium [&_input]:mt-2 [&_textarea]:mt-2"
          >
            {step === 1 ? (
              <>
                <label>
                  Journey title
                  <Input
                    {...field("title")}
                    required
                    maxLength={90}
                    placeholder="A slow weekend in Coorg"
                  />
                </label>
                <label>
                  Destination or activity
                  <Input
                    {...field("destination")}
                    required
                    maxLength={100}
                    placeholder="Coorg or a forest walk"
                  />
                </label>
                <label>
                  Your invitation
                  <Textarea
                    {...field("introduction")}
                    required
                    maxLength={600}
                    rows={4}
                    placeholder="What would you love to do together? Leave out contact details and meeting points."
                  />
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label>
                    Starting city (optional)
                    <Input {...field("origin")} maxLength={80} />
                  </label>
                  <label>
                    {trip?.confirmedDatePolls?.length
                      ? "Month agreed in group chat"
                      : "Month (blank for flexible)"}
                    <Input
                      type="month"
                      {...field("month")}
                      readOnly={!!trip?.confirmedDatePolls?.length}
                    />
                  </label>
                </div>
                <details open={!!(values.min || values.max)}>
                  <summary className="cursor-pointer py-2 text-primary">
                    Budget per person (optional)
                  </summary>
                  <fieldset className="min-w-0">
                    <legend className="text-muted-foreground">
                      Enter a range or leave both blank.
                    </legend>
                    <div className="grid grid-cols-3 gap-2">
                      <select
                        aria-label="Currency"
                        {...field("currency")}
                        className={selectStyle}
                      >
                        {["INR", "USD", "EUR", "GBP"].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                      <Input
                        aria-label="Minimum budget"
                        type="number"
                        min={0}
                        max={100000000}
                        placeholder="Min"
                        {...field("min")}
                      />
                      <Input
                        aria-label="Maximum budget"
                        type="number"
                        min={0}
                        max={100000000}
                        placeholder="Max"
                        {...field("max")}
                      />
                    </div>
                  </fieldset>
                </details>
              </>
            ) : (
              <>
                <label>
                  Group size including you
                  <select className={selectStyle} {...field("capacity")}>
                    {Array.from({ length: limit - 1 }, (_, i) => (
                      <option key={i} value={i + 2}>
                        {i + 2} travellers
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Travel pace
                  <select className={selectStyle} {...field("pace")}>
                    <option value="">Decide together</option>
                    <option value="relaxed">Relaxed</option>
                    <option value="balanced">Balanced</option>
                    <option value="active">Active</option>
                  </select>
                </label>
                <label>
                  Shared interests
                  <Input
                    {...field("interests")}
                    maxLength={120}
                    placeholder="Photography, local food"
                  />
                </label>
                <label>
                  Languages
                  <Input {...field("languages")} maxLength={80} />
                </label>
                <label>
                  What can the group decide together?
                  <Textarea {...field("flexibleDetails")} maxLength={240} />
                </label>
              </>
            )}
          </fieldset>
        )}
        {storageFailed && (
          <p role="alert">
            This browser cannot keep your draft through a refresh. Enable
            session storage before signing in.
          </p>
        )}
        {stale && (
          <div role="alert">
            Another save changed this draft. Copy any edits you want to keep
            first.{" "}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setSession({
                  ...session,
                  step: 1,
                  values: toForm(limit, trip?.title, trip?.fellowship),
                  baseRev: trip?.rev,
                })
              }
            >
              Load saved version
            </Button>
          </div>
        )}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          {step !== 1 && (
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => {
                setError("");
                setSession({ ...session, step: step === 3 ? 2 : 1 });
              }}
            >
              Back
            </Button>
          )}
          <Button
            key={step}
            disabled={
              saving || stale || (step === 3 && !owner && storageFailed)
            }
            type="submit"
            variant={step === 3 && canPublish ? "outline" : "default"}
          >
            {step === 1
              ? "Choose your group"
              : step === 2
                ? "Review invitation"
                : !owner
                  ? "Sign in to continue"
                  : trip
                    ? "Save changes"
                    : "Save privately"}
            <ArrowRight className="ml-2 size-4" aria-hidden />
          </Button>
          {step === 3 && canPublish && (
            <Button
              type="button"
              disabled={saving || stale}
              onClick={(event) => void submit(event, true)}
            >
              Publish invitation
            </Button>
          )}
          {!saving && (
            <Button asChild variant="ghost">
              <Link to={owner ? "/dashboard" : "/"}>Leave for now</Link>
            </Button>
          )}
          {saving && <p role="status">Saving…</p>}
        </div>
      </form>
    </div>
  );
}
