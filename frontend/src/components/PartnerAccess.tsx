import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { AgencyAuthProvider } from "@/context/AgencyAuthContext";
import { usePartnerAccess } from "@/hooks/usePartnerAccess";
import { Button } from "@/components/ui/button";

export function PartnerNotice({ access }: { access: ReturnType<typeof usePartnerAccess> }) {
  const { status, retry, checking, offline } = access;
  if (status === "loading") return <p role="status">Checking partner access...</p>;
  const disabled = status === "disabled";
  const invited = status === "invitation";
  return <section className="mx-auto w-full max-w-md space-y-4 rounded-2xl border bg-card p-7 shadow-sm">
    <h1 className="font-display text-2xl font-semibold" role={disabled || invited ? undefined : "alert"}>
      {disabled ? "Agency workspaces are switched off" : invited ? "Agencies join by invitation" : "We couldn't check partner access"}
    </h1>
    <p className="text-sm leading-relaxed text-muted-foreground">
      {disabled ? "Agency sign-in and new applications are unavailable. You can still browse the travel directory."
        : invited ? "Use the link in your invitation to join your team. If you need a link, ask the workspace owner to invite you."
        : offline ? "Check your connection and try again."
        : "Partner access isn't available right now. Try again later."}
    </p>
    {disabled ? <Button asChild><Link to="/agencies">Browse agencies</Link></Button>
      : invited ? <Button asChild><Link to="/agency/login">Agency sign in</Link></Button>
      : <Button disabled={checking} onClick={retry}>{checking ? "Checking..." : "Retry"}</Button>}
      {status === "unavailable" && access.workspace && <Link className="block text-sm underline" to="/agency/login">Agency sign in</Link>}
  </section>;
}

// Check the workspace before mounting auth, tenant lookup or invitation preview.
// Existing partners can sign in even if the separate intake flag is missing.
export function PartnerRoute({ children }: { children: ReactNode }) {
  const access = usePartnerAccess();
  if (access.workspace) return <AgencyAuthProvider>{children}</AgencyAuthProvider>;
  return <main className="grid min-h-screen place-items-center bg-muted p-5"><PartnerNotice access={access} /></main>;
}
