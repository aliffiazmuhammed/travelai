import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/services/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { styleLabels, type StyleField, type VisibleStyle, type TravelStyle } from "@/types/travelStyle";

const fields = Object.keys(styleLabels) as StyleField[];
const empty: TravelStyle = { pace: "", languages: "", interests: "", origin: "", publicFields: [], introductionFields: [] };

export function StylePreview({ style, selected = fields, fallback }: {
  style?: VisibleStyle; selected?: StyleField[]; fallback?: string;
}) {
  const visible = fields.filter(key => selected.includes(key) && style?.[key]?.trim());
  if (!visible.length) return fallback ? <p className="text-sm text-muted-foreground">{fallback}</p> : null;
  return <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
    {visible.map(key => <div className="min-w-0 break-words" key={key}>
      <dt className="text-xs text-muted-foreground">{styleLabels[key]}</dt>
      <dd className={key === "pace" ? "capitalize" : ""}>{style![key]}</dd>
    </div>)}
  </dl>;
}

export function useTravelStyle(userId?: string, enabled = true) {
  return useQuery({
    queryKey: ["travel-style", userId], queryFn: () => api.getTravelStyle(),
    enabled: !!userId && enabled, retry: false, gcTime: 0, staleTime: 0, refetchOnWindowFocus: true,
  });
}

export function TravelStyleEditor({ userId }: { userId: string }) {
  const query = useTravelStyle(userId);
  const client = useQueryClient();
  const [draft, setDraft] = useState<TravelStyle | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const style = draft ?? query.data?.style ?? empty;
  const change = (patch: Partial<TravelStyle>) => {
    setNotice("");
    const next = { ...style, ...patch };
    for (const scope of ["publicFields", "introductionFields"] as const) {
      next[scope] = next[scope].filter(key => next[key].trim());
    }
    setDraft(next);
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !draft) return;
    setBusy(true);
    try {
      const result = await api.saveTravelStyle(draft);
      client.setQueryData(["travel-style", userId], result);
      setDraft(null);
      setNotice("Travel preferences saved.");
      void client.invalidateQueries({ queryKey: ["invitation"] });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <form id="travel-style" className="mt-8 scroll-mt-24 space-y-5 border-t pt-6" onSubmit={save}>
    <div className="space-y-2">
      <h2 className="text-xl font-semibold">How you travel</h2>
      <p className="text-sm text-muted-foreground">All fields are optional and private by default. Public details appear on your traveller page and invitations you host. Introduction details appear on pending requests, including those already sent.</p>
      <p className="text-sm">Enter a value to choose who sees it. Use a city or region only. Leave out addresses, contact details and links.</p>
    </div>
    {query.isError ? <Button type="button" variant="outline" onClick={() => void query.refetch()}>Retry loading preferences</Button>
      : !query.data ? <p role="status">{query.isPaused ? "Reconnect to load your preferences." : "Loading preferences…"}</p>
      : <fieldset className="space-y-5" disabled={busy}>
        {fields.map(key => <fieldset className="space-y-2" key={key}>
          <legend className="text-sm font-semibold">{styleLabels[key]}</legend>
          {key === "pace" ? <select className="h-10 w-full rounded-md border bg-background px-3 text-sm" aria-label={styleLabels[key]}
            value={style[key]} onChange={event => change({ pace: event.target.value })}>
            <option value="">No preference</option>
            <option value="relaxed">Relaxed</option><option value="balanced">Balanced</option><option value="active">Active</option>
          </select> : <Input aria-label={styleLabels[key]} value={style[key]} maxLength={key === "origin" ? 60 : 100}
            placeholder={{ languages: "English, Kannada", interests: "Hiking, local food", origin: "Karnataka" }[key]}
            onChange={event => change({ [key]: event.target.value })} />}
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {(["publicFields", "introductionFields"] as const).map(scope =>
              <label key={scope} className="flex items-center gap-2">
                <input type="checkbox" className="size-4" disabled={!style[key].trim()} checked={style[scope].includes(key)}
                  onChange={event => change({ [scope]: event.target.checked
                    ? [...style[scope], key] : style[scope].filter(item => item !== key) })} />
                {scope === "publicFields" ? "Public" : "In introductions"}
              </label>)}
          </div>
        </fieldset>)}
        <div className="space-y-4 rounded-xl bg-muted/50 p-4">
          <div><h3 className="mb-2 text-sm font-semibold">Public profile preview</h3>
            <StylePreview style={style} selected={style.publicFields} fallback="No public travel details." /></div>
          <div><h3 className="mb-2 text-sm font-semibold">Introduction preview</h3>
            <StylePreview style={style} selected={style.introductionFields} fallback="No extra details in introductions." /></div>
        </div>
        <Button disabled={!draft || busy}>{busy ? "Saving…" : "Save travel preferences"}</Button>
      </fieldset>}
    <p role="status" className="text-sm">{notice}</p>
  </form>;
}
