import { useEffect, useState } from "react";
import { api } from "@/services/api";
import type { HandleAvailability } from "@/lib/travellerHandle";

/** Debounced server check for a normalized handle that differs from the saved one. */
export function useHandleAvailability(handle: string, saved = "") {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HandleAvailability | null>(null);

  useEffect(() => {
    if (!handle || handle === saved) {
      setResult(null);
      setBusy(false);
      return;
    }
    let cancelled = false;
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const next = await api.checkHandleAvailability(handle);
        if (!cancelled) setResult(next);
      } catch {
        if (!cancelled) setResult(null);
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [handle, saved]);

  return { busy, result };
}
