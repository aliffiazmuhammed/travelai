// Cosmetic only. The protected dashboard always checks the real session.
const key = "waytowalk:journeys-until";
const week = 7 * 24 * 60 * 60 * 1000;
let inMemory = 0;

export function journeysUntil() {
  try {
    const until = Number(localStorage.getItem(key));
    return Number.isFinite(until) ? until : 0;
  } catch {
    return inMemory;
  }
}

export function rememberJourneys(signedIn: boolean, newSession = false) {
  const current = journeysUntil();
  if (signedIn && !newSession && current > Date.now()) return;
  inMemory = signedIn ? Date.now() + week : 0;
  try {
    if (signedIn) localStorage.setItem(key, String(inMemory));
    else localStorage.removeItem(key);
  } catch {
    // Storage may be unavailable in private browsing.
  }
  window.dispatchEvent(new Event("waytowalk:session-change"));
}

export function watchJourneys(update: () => void) {
  let timer: number | undefined;
  function sync() {
    window.clearTimeout(timer);
    const remaining = journeysUntil() - Date.now();
    if (remaining > 0) timer = window.setTimeout(sync, Math.min(remaining, week));
    update();
  }
  const events = ["storage", "pageshow", "waytowalk:session-change"];
  events.forEach(event => window.addEventListener(event, sync));
  sync();
  return () => {
    window.clearTimeout(timer);
    events.forEach(event => window.removeEventListener(event, sync));
  };
}
