import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import Navbar from "@/components/Navbar";
import { TravellerBreadcrumbs } from "@/components/traveller/TravellerBreadcrumbs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, ApiError } from "@/services/api";
import { applyPageMeta } from "@/lib/meta";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  MailCheck,
  ShieldCheck,
  XCircle,
} from "lucide-react";

type ApplicantStatus = {
  name: string;
  email: string;
  phone: string;
  note: string;
  status: "pending" | "approved" | "rejected";
  emailVerified: boolean;
  emailVerifiedAt?: string;
  needsCorrection: boolean;
  correctionNote?: string;
  correctionRequestedAt?: string;
  submittedAt: string;
  decidedAt?: string;
};

function formatDate(iso?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const AgencyApplicationStatus = () => {
  const { token = "" } = useParams<{ token: string }>();
  const [application, setApplication] = useState<ApplicantStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [verifying, setVerifying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    return applyPageMeta({
      title: "Application status · waytowalk",
      description: "Private review status for your travel agency application.",
      ogType: "website",
    });
  }, []);

  const syncForm = (row: ApplicantStatus) => {
    setName(row.name);
    setEmail(row.email);
    setPhone(row.phone);
    setNote(row.note);
  };

  const loadStatus = useCallback(async () => {
    if (!token) {
      setError("This application status link is invalid.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await api.getAgencyApplicationStatus(token);
      setApplication(response.application);
      syncForm(response.application);
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : "We could not find an application for this private link."
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleVerifyEmail = async () => {
    if (!token || verifying) return;
    setVerifying(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const response = await api.resendAgencyEmailVerification(token);
      setActionNotice(
        response.message ||
          `Check ${response.email} for a single-use verification link.`
      );
    } catch (err) {
      setActionError(
        err instanceof ApiError && err.message
          ? err.message
          : "Could not send a verification email right now."
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleUpdate = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || !application || application.status !== "pending" || saving) return;
    setSaving(true);
    setActionError(null);
    setActionNotice(null);
    try {
      const nextEmail = email.trim().toLowerCase();
      const response = await api.updateAgencyApplication(token, {
        name: name.trim(),
        ...(nextEmail && nextEmail !== application.email.toLowerCase()
          ? { email: nextEmail }
          : {}),
        phone: phone.trim(),
        note: note.trim(),
      });
      setApplication(response.application);
      syncForm(response.application);
      setActionNotice(
        response.message || "Updates saved for our review team."
      );
    } catch (err) {
      setActionError(
        err instanceof ApiError && err.message
          ? err.message
          : "Could not save your updates. Check your phone number format (+country code)."
      );
    } finally {
      setSaving(false);
    }
  };

  const statusMeta = application
    ? application.status === "approved"
      ? {
          label: "Approved",
          icon: CheckCircle2,
          className: "border-success/40 bg-success/10 text-success-ink",
        }
      : application.status === "rejected"
        ? {
            label: "Declined",
            icon: XCircle,
            className: "border-destructive/40 bg-destructive/10 text-destructive-ink",
          }
        : application.needsCorrection
          ? {
              label: "Changes requested",
              icon: AlertCircle,
              className: "border-warning/40 bg-warning/10 text-warning-ink",
            }
          : {
              label: "Pending review",
              icon: Clock,
              className: "border-primary/30 bg-primary/10 text-primary",
            }
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-gradient-hero">
      <Navbar />
      <main id="main-content" className="container mx-auto max-w-2xl flex-1 px-4 pb-20 pt-24">
        <TravellerBreadcrumbs
          items={[
            { label: "Agencies", to: "/agencies" },
            { label: "Apply to join", to: "/agencies/apply" },
            { label: "Application status" },
          ]}
        />

        <section className="mt-6 rounded-3xl border border-border/70 bg-card p-6 shadow-sm sm:p-8">
          {loading ? (
            <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Loading your application…
            </div>
          ) : error || !application || !statusMeta ? (
            <div className="space-y-4">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-destructive/10 text-destructive-ink">
                <XCircle className="h-5 w-5" aria-hidden="true" />
              </span>
              <h1 className="font-display text-2xl font-semibold text-foreground">
                Status link unavailable
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {error || "This private link is invalid or applications are closed."}
              </p>
              <Button asChild variant="outline" className="rounded-xl text-xs font-bold">
                <Link to="/agencies/apply">Back to application form</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Private status page
                  </p>
                  <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                    {application.name}
                  </h1>
                  <p className="text-xs text-muted-foreground">
                    Submitted {formatDate(application.submittedAt)} · {application.email}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${statusMeta.className}`}
                >
                  <statusMeta.icon className="h-3.5 w-3.5" aria-hidden="true" />
                  {statusMeta.label}
                </span>
              </div>

              {!application.emailVerified ? (
                <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-foreground">Confirm your email</p>
                    <p className="text-xs text-muted-foreground">
                      We send a single-use link to {application.email}. This status page cannot verify the address on its own.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="hero"
                    size="sm"
                    disabled={verifying}
                    onClick={handleVerifyEmail}
                    className="shrink-0 gap-1.5 rounded-xl text-xs font-bold"
                  >
                    {verifying ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    Send verification email
                  </Button>
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-xs font-medium text-success-ink">
                  <MailCheck className="h-4 w-4" aria-hidden="true" />
                  Email verified
                  {application.emailVerifiedAt
                    ? ` on ${formatDate(application.emailVerifiedAt)}`
                    : ""}
                </p>
              )}

              {application.status === "pending" && application.needsCorrection && (
                <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4 text-xs leading-5 text-warning-ink">
                  <p className="font-semibold">Our team requested an update</p>
                  <p className="mt-1">
                    {application.correctionNote || "Please review and update your details below."}
                  </p>
                </div>
              )}

              {application.status === "approved" && (
                <div className="space-y-2 rounded-2xl border border-success/40 bg-success/10 p-4 text-xs leading-5 text-success-ink">
                  <p className="font-semibold">Your agency application was approved</p>
                  <p>
                    We have approved your request{application.decidedAt ? ` on ${formatDate(application.decidedAt)}` : ""}. Look out for your workspace sign-in details from our team, then sign in to get started.
                  </p>
                  <Button asChild variant="outline" size="sm" className="mt-2 rounded-xl bg-background text-xs font-bold">
                    <Link to="/agency/login">Go to workspace sign in</Link>
                  </Button>
                </div>
              )}

              {application.status === "rejected" && (
                <div className="space-y-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-xs leading-5 text-foreground">
                  <p className="font-semibold">This application was declined</p>
                  <p className="text-muted-foreground">
                    We were not able to approve this application
                    {application.decidedAt ? ` (${formatDate(application.decidedAt)})` : ""}. Internal review notes remain private. You may submit a new application later if your details change.
                  </p>
                  <Button asChild variant="outline" size="sm" className="mt-2 rounded-xl text-xs font-bold">
                    <Link to="/agencies/apply">Start a new application</Link>
                  </Button>
                </div>
              )}

              {actionError && (
                <p
                  role="alert"
                  className="rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs font-semibold text-destructive"
                >
                  {actionError}
                </p>
              )}

              {actionNotice && (
                <p
                  role="status"
                  className="rounded-xl border border-success/30 bg-success/10 px-3 py-2 text-xs font-semibold text-success-ink"
                >
                  {actionNotice}
                </p>
              )}

              {application.status === "pending" ? (
                <form onSubmit={handleUpdate} className="space-y-4 border-t border-border/60 pt-5">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      Update application details
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      While pending, no workspace or public listing exists and your application cannot access traveller groups.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="status-name" className="text-xs font-bold">
                      Agency name
                    </Label>
                    <Input
                      id="status-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={80}
                      disabled={saving}
                      className="h-11 rounded-xl text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="status-email" className="text-xs font-bold">
                      Work email
                    </Label>
                    <Input
                      id="status-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={160}
                      disabled={saving}
                      className="h-11 rounded-xl text-sm"
                    />
                    <p className="text-xs text-muted-foreground">
                      Changing your email resets verification and sends a fresh single-use link to the new address.
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="status-phone" className="text-xs font-bold">
                      Phone (with country code)
                    </Label>
                    <Input
                      id="status-phone"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      maxLength={20}
                      placeholder="+919876543210"
                      disabled={saving}
                      className="h-11 rounded-xl text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="status-note" className="text-xs font-bold">
                      About your trips (optional)
                    </Label>
                    <Textarea
                      id="status-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      maxLength={600}
                      disabled={saving}
                      className="min-h-[96px] resize-none rounded-xl text-xs"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="hero"
                    disabled={saving}
                    className="h-11 w-full rounded-xl text-xs font-bold"
                  >
                    {saving ? "Saving…" : application.needsCorrection ? "Resubmit updates" : "Save updates"}
                  </Button>
                </form>
              ) : null}

              <p className="border-t border-border/60 pt-4 text-xs text-muted-foreground">
                Keep this link private. Only people with this link can view your application status.
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default AgencyApplicationStatus;
