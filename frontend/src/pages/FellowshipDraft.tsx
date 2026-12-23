import Trail from "@/components/Trail";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, LockKeyhole, Users } from "lucide-react";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/UserContext";
import { useFellowshipConfig } from "@/hooks/useFellowshipConfig";
import { fromSearch, readIdeaSession, toForm, toIdea, type IdeaForm, type IdeaSession } from "@/lib/fellowshipDraft";
import { api } from "@/services/api";
import type { Trip } from "@/types/trip";

export default function FellowshipDraft() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const config = useFellowshipConfig();
  const draft = useQuery({
    queryKey: ["idea", user?._id, id],
    enabled: !!id && !!user && !!config.data?.enabled,
    queryFn: () => api.getTrip(id!, true),
    retry: false, gcTime: 0, staleTime: 0,
  });
  const unavailable = id && (!draft.data?.isIdeaDraft || draft.data.recruitment === "open" || draft.data.role !== "owner");
  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main id="main-content" className="container mx-auto max-w-5xl px-5 pb-16 pt-28">
        {loading || config.isPending ? <p role="status">Opening your draft…</p>
          : config.isError ? <Button onClick={() => config.refetch()}>Retry loading fellowship settings</Button>
          : !config.data.enabled ? <p>Fellowship creation is paused. <Link className="underline" to="/">Back home</Link></p>
          : id && draft.isPending ? <p role="status">Loading your idea…</p>
          : draft.isError ? <Button onClick={() => draft.refetch()}>Retry loading your draft</Button>
          : unavailable ? <p role="alert">Only the host can edit this idea.</p>
          : <IdeaEditor key={`${user?._id}:${id}`} limit={config.data.capacityLimit}
              owner={user?._id} trip={draft.data} />}
      </main>
    </div>
  );
}

const guestKey = "fellowship:guest:new";
const selectStyle = "mt-2 h-11 w-full rounded-md border border-input bg-background px-3 text-sm";

function IdeaEditor({ limit, owner, trip }: { limit: number; owner?: string; trip?: Trip }) {
  const navigate = useNavigate();
  const location = useLocation();
  const key = owner ? `fellowship:${owner}:${trip?._id ?? "new"}` : guestKey;
  const transfer = !!owner && !trip && location.state?.resumeGuest === true;
  const [session, setSession] = useState<IdeaSession>(() =>
    (transfer ? readIdeaSession(guestKey) : undefined) ?? readIdeaSession(key) ?? {
      step: 1, values: trip ? toForm(limit, trip.title, trip.fellowship) : fromSearch(limit, location.search),
      attempt: crypto.randomUUID(), baseRev: trip?.rev,
    });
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
  useEffect(() => { heading.current?.focus(); }, [step]);

  function field(name: keyof IdeaForm) {
    return {
      value: values[name],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const value = e.target.value;
        setError("");
        setSession(prev => ({ ...prev, values: { ...prev.values, [name]: value } }));
      },
    };
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy.current || stale) return;
    try {
      const idea = toIdea(values, limit);
      if (step === 1) {
        setSession({ ...session, step: 2 });
        return;
      }
      if (!owner) {
        sessionStorage.setItem(guestKey, JSON.stringify(session));
        navigate("/auth", { state: { from: { pathname: "/fellowships/new", state: { resumeGuest: true } } } });
        return;
      }
      busy.current = true;
      setSaving(true);
      if (trip && !session.baseRev) throw new Error("Reopen the draft to check its current version.");
      const saved = await api.saveIdea(idea, session.attempt,
        trip ? { id: trip._id, baseRev: session.baseRev! } : undefined);
      if (!saved.id) throw new Error("Couldn't confirm your save. Please retry.");
      try { sessionStorage.removeItem(key); } catch { /* Server save is authoritative. */ }
      navigate("/dashboard", { replace: true, state: { ideaId: saved.id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save this idea. Please try again.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr] lg:gap-14">
      <form onSubmit={submit} className="space-y-6">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          {trip ? "Edit fellowship" : "Start a fellowship"} · {step} of 2
        </p>
        <h1 ref={heading} tabIndex={-1} className="font-display text-4xl tracking-tight outline-none">
          {step === 1 ? "Where to next?" : "Who’s coming along?"}
        </h1>
        {step === 1 ? <p className="text-muted-foreground">Give your future travel partners a sense of the trip. You can decide the details together.</p>
          : <p className="text-muted-foreground">Include yourself in the group size. Everything else on this step is optional.</p>}
        <fieldset disabled={saving} className="grid min-w-0 gap-5 text-sm font-medium [&_input]:mt-2 [&_textarea]:mt-2">
          {step === 1 ? <>
            <label>Journey title<Input {...field("title")} required maxLength={90} placeholder="A slow weekend in Coorg" /></label>
            <label>Destination or activity<Input {...field("destination")} required maxLength={100} placeholder="Coorg or a forest walk" /></label>
            <label>Your invitation<Textarea {...field("introduction")} required maxLength={600} rows={4}
              placeholder="What would you love to do together? Leave out contact details and meeting points." /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label>Starting city (optional)<Input {...field("origin")} maxLength={80} /></label>
              <label>{trip?.confirmedDatePolls?.length ? "Month agreed in group chat" : "Month (blank for flexible)"}
                <Input type="month" {...field("month")} readOnly={!!trip?.confirmedDatePolls?.length} /></label>
            </div>
            <fieldset className="min-w-0">
              <legend>Budget per person (leave both blank if undecided)</legend>
              <div className="grid grid-cols-3 gap-2">
                <select aria-label="Currency" {...field("currency")} className={selectStyle}>
                  {["INR", "USD", "EUR", "GBP"].map(c => <option key={c}>{c}</option>)}
                </select>
                <Input aria-label="Minimum budget" type="number" min={0} max={100000000} placeholder="Min" {...field("min")} />
                <Input aria-label="Maximum budget" type="number" min={0} max={100000000} placeholder="Max" {...field("max")} />
              </div>
            </fieldset>
          </> : <>
            <label>Total group size<select className={selectStyle} {...field("capacity")}>
              {Array.from({ length: limit - 1 }, (_, i) => <option key={i} value={i + 2}>{i + 2} travellers</option>)}
            </select></label>
            <label>Travel pace<select className={selectStyle} {...field("pace")}>
              <option value="">Decide together</option><option value="relaxed">Relaxed</option>
              <option value="balanced">Balanced</option><option value="active">Active</option>
            </select></label>
            <label>Shared interests<Input {...field("interests")} maxLength={120} placeholder="Photography, local food" /></label>
            <label>Languages<Input {...field("languages")} maxLength={80} /></label>
            <label>What can the group decide together?<Textarea {...field("flexibleDetails")} maxLength={240} /></label>
          </>}
        </fieldset>
        {storageFailed && <p role="alert">This browser cannot keep your draft through a refresh. Enable session storage before signing in.</p>}
        {stale && <div role="alert">Another save changed this draft. Copy any edits you want to keep first.{" "}
          <Button type="button" variant="outline" onClick={() => setSession({ ...session, step: 1,
            values: toForm(limit, trip?.title, trip?.fellowship), baseRev: trip?.rev })}>Load saved version</Button></div>}
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-3">
          {step === 2 && <Button type="button" variant="outline" disabled={saving}
            onClick={() => { setError(""); setSession({ ...session, step: 1 }); }}>Back</Button>}
          <Button disabled={saving || stale || (step === 2 && !owner && storageFailed)} type="submit">
            {step === 1 ? "Choose your group" : !owner ? "Sign in to continue" : saving ? "Saving…" : "Save privately"}
            <ArrowRight className="ml-2 size-4" aria-hidden />
          </Button>
          <Button asChild variant="ghost"><Link to={owner ? "/dashboard" : "/"}>Leave for now</Link></Button>
        </div>
      </form>
      <aside aria-label="Invitation preview" className="h-fit space-y-4 rounded-3xl border bg-card p-6 lg:sticky lg:top-28">
        <div className="partner-preview"><Trail compact /></div>
        <p className="flex items-center gap-2 text-sm font-semibold"><LockKeyhole className="size-4" /> Private preview</p>
        <h2 className="break-words font-display text-3xl">{values.title || "Your journey"}</h2>
        <p className="break-words text-sm text-muted-foreground">{[values.origin && "From " + values.origin, values.destination, values.month || "Flexible dates"].filter(Boolean).join(" · ")}</p>
        <p className="whitespace-pre-wrap break-words">{values.introduction || "Your invitation will appear here."}</p>
        <p className="flex items-center gap-2"><Users className="size-4" /> Up to {values.capacity} travellers</p>
        <p>{values.min && values.max ? `${values.currency} ${values.min}–${values.max} per person` : "Budget undecided"}</p>
        <p className="break-words">{[values.pace, values.interests, values.languages].filter(Boolean).join(" · ")}</p>
        {values.flexibleDetails && <p className="break-words">To decide together — {values.flexibleDetails}</p>}
        <p className="border-t pt-4 text-sm text-muted-foreground">Saving keeps this idea in My journeys. Nobody else can discover it or request to join.</p>
      </aside>
    </div>
  );
}
