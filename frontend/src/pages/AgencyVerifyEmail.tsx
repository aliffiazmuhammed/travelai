import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { TravellerBreadcrumbs } from "@/components/traveller/TravellerBreadcrumbs";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/services/api";
import { applyPageMeta } from "@/lib/meta";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";

/**
 * `/agencies/verify-email/:token` (Phase 34 / Issue #27).
 * Consumes the separate single-use mailbox ownership proof sent only to the
 * applicant's email address. Tracking links cannot verify an email.
 */
const AgencyVerifyEmail = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [state, setState] = useState<"loading" | "verified" | "error">("loading");
  const [email, setEmail] = useState<string>("");
  const [error, setError] = useState<string>("");

  useEffect(() => {
    return applyPageMeta({
      title: "Verify email · waytowalk",
      description: "Confirm your agency application email address.",
      ogType: "website",
    });
  }, []);

  useEffect(() => {
    if (!token) {
      setState("error");
      setError("This verification link is invalid or has expired.");
      return;
    }
    let cancelled = false;
    api
      .confirmAgencyEmailVerification(token)
      .then((res) => {
        if (cancelled) return;
        setEmail(res.application.email);
        setState("verified");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError && err.message
            ? err.message
            : "This verification link is invalid, expired, or has already been used."
        );
        setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="flex min-h-screen flex-col bg-gradient-hero">
      <Navbar />
      <main id="main-content" className="container mx-auto max-w-lg flex-1 px-4 pb-20 pt-24">
        <TravellerBreadcrumbs
          items={[
            { label: "Agencies", to: "/agencies" },
            { label: "Apply to join", to: "/agencies/apply" },
            { label: "Verify email" },
          ]}
        />
        <section className="mt-6 rounded-3xl border border-border/70 bg-card p-6 text-center shadow-sm sm:p-8">
          {state === "loading" ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Confirming your email…
            </div>
          ) : state === "verified" ? (
            <div className="space-y-4">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-success/10 text-success-ink">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <h1 className="font-display text-2xl font-semibold text-foreground">
                Email verified
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Confirmed <strong>{email}</strong>. Your application is now eligible for team review.
              </p>
              <Button asChild variant="outline" className="rounded-xl text-xs font-bold">
                <Link to="/agencies">Back to directory</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-destructive/10 text-destructive-ink">
                <XCircle className="h-6 w-6" aria-hidden="true" />
              </span>
              <h1 className="font-display text-2xl font-semibold text-foreground">
                Verification link unavailable
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {error}
              </p>
              <p className="text-xs text-muted-foreground">
                Open your private application status link to request a fresh verification email.
              </p>
              <Button asChild variant="outline" className="rounded-xl text-xs font-bold">
                <Link to="/agencies/apply">Back to application form</Link>
              </Button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default AgencyVerifyEmail;
