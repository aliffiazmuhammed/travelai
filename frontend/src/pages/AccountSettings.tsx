import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Trash2,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDestructive } from "@/components/ui/confirm-destructive";
import { focusFirstInvalidAfterRender } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import Navbar from "@/components/Navbar";
import { PasswordStrength } from "@/components/auth/PasswordStrength";
import { ChatRecoverySettings } from "@/components/profile/ChatRecoverySettings";
import { useAuth } from "@/context/UserContext";
import { api } from "@/services/api";
import { avatarSrc } from "@/lib/avatar";
import { DEFAULT_PASSWORD_POLICY, passwordProblem } from "@/lib/passwordPolicy";
import { formatDate } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { AccountDeletionRequest } from "@/types/auth";
import type { BlockedAccount } from "@/types/gallery";
/** One password row: label on the left, masked field on the right, eye toggle. */
const PasswordField: React.FC<{
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  minLength?: number;
  maxLength?: number;
  error?: string | null;
}> = ({
  id,
  label,
  value,
  onChange,
  autoComplete,
  minLength,
  maxLength,
  error,
}) => {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="grid gap-2 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-center sm:gap-4">
      <Label
        htmlFor={id}
        className="text-xs font-semibold text-foreground sm:text-sm"
      >
        {label}
      </Label>
      <div className="space-y-1.5">
        <div className="relative">
          <Input
            id={id}
            name={id}
            type={revealed ? "text" : "password"}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            autoComplete={autoComplete}
            minLength={minLength}
            maxLength={maxLength}
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className={cn(
              "h-11 rounded-xl pr-11",
              error && "border-destructive focus-visible:ring-destructive",
            )}
          />
          <button
            type="button"
            onClick={() => setRevealed((previous) => !previous)}
            aria-label={
              revealed
                ? `Hide ${label.toLowerCase()}`
                : `Show ${label.toLowerCase()}`
            }
            aria-pressed={revealed}
            className="absolute right-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {revealed ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
        {error ? (
          <p
            id={`${id}-error`}
            role="alert"
            className="text-xs font-semibold text-destructive"
          >
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
};
export default function SettingsRoute() {
  const { user } = useAuth();
  return <AccountSettings key={user?._id} />;
}

function AccountSettings() {
  const { user, loading, changePassword } = useAuth();
  const [blocksStatus, setBlocksStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [attempt, retry] = useState(0);
  const passwordFormRef = useRef<HTMLFormElement | null>(null);
  // Password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordField, setPasswordField] = useState<
    "current" | "new" | "confirm" | null
  >(null);
  // Account deletion request (C-08 / D-F). Phase 4 queues a request for the
  // support team; nothing is removed from a click.
  const [deletionRequest, setDeletionRequest] =
    useState<AccountDeletionRequest | null>(null);
  const [deletionOpen, setDeletionOpen] = useState(false);
  const [deletionReason, setDeletionReason] = useState("");
  const [deletionBusy, setDeletionBusy] = useState(false);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  // The API returns the latest request (#38): only a pending one blocks a new
  // request; a rejected one is shown so the traveller sees the outcome.
  const pendingDeletion =
    deletionRequest?.status === "pending" ? deletionRequest : null;
  const rejectedDeletion =
    deletionRequest?.status === "rejected" ? deletionRequest : null;

  // Block list (Milestone 8 G5) — who cannot request to join my trips.
  const [blocks, setBlocks] = useState<BlockedAccount[]>([]);
  const [blocksBusy, setBlocksBusy] = useState<string | null>(null);
  // C-08: an open request is shown instead of the form, so a refresh does not
  // invite a duplicate request. Failure is non-fatal — the button still works.
  useEffect(() => {
    if (!user?._id) return;

    let cancelled = false;
    api
      .getAccountDeletionRequest()
      .then((result) => {
        if (!cancelled) setDeletionRequest(result.request ?? null);
      })
      .catch(() => {
        if (!cancelled) setDeletionRequest(null);
      });

    return () => {
      cancelled = true;
    };
  }, [user?._id]);
  useEffect(() => {
    if (!user?._id) return;

    setBlocksStatus("loading");
    let cancelled = false;
    api
      .getBlocks()
      .then((result) => {
        if (!cancelled) {
          setBlocks(result.blocks || []);
          setBlocksStatus("ready");
        }
      })
      .catch(() => {
        if (!cancelled) setBlocksStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [user?._id, attempt]);

  const handleUnblock = async (block: BlockedAccount) => {
    setBlocksBusy(block.userId);
    try {
      await api.unblockUser(block.userId);
      setBlocks((previous) =>
        previous.filter((row) => row.userId !== block.userId),
      );
      toast.success(`${block.label} can request to join your trips again.`);
    } catch (err) {
      toast.error(
        (err instanceof Error && err.message) ||
          "That account could not be unblocked.",
      );
    } finally {
      setBlocksBusy(null);
    }
  };
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return <Navigate to="/auth" replace />;
  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordField(null);

    const fail = (field: "current" | "new" | "confirm", message: string) => {
      setPasswordField(field);
      setPasswordError(message);
      focusFirstInvalidAfterRender(passwordFormRef.current);
    };

    const problem = passwordProblem(newPassword, DEFAULT_PASSWORD_POLICY, {
      email: user?.email,
      name: user?.name,
    });
    if (problem) {
      fail("new", problem);
      return;
    }
    if (newPassword !== confirmPassword) {
      fail("confirm", "The two new passwords do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      fail("new", "Your new password must be different from the current one.");
      return;
    }

    setPasswordBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated.");
    } catch (error) {
      setPasswordError(
        (error instanceof Error && error.message) ||
          "We could not update your password. Please try again.",
      );
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRequestDeletion = async () => {
    setDeletionError(null);
    setDeletionBusy(true);
    try {
      const result = await api.requestAccountDeletion(deletionReason);
      setDeletionRequest(result.request ?? null);
      setDeletionOpen(false);
      setDeletionReason("");
      toast.success(result.message || "Your request is in.");
    } catch (error) {
      // Keep the dialog open with the server's reason, and toast it too so the
      // failure is visible even if the dialog is dismissed.
      const message =
        (error instanceof Error && error.message) ||
        "We couldn't record that request. Please try again.";
      setDeletionOpen(true);
      setDeletionError(message);
      toast.error(message);
    } finally {
      setDeletionBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <main
        id="main-content"
        tabIndex={-1}
        className="container mx-auto max-w-3xl space-y-5 px-4 pb-20 pt-24"
      >
        <Link
          to="/profile"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Traveller profile
        </Link>
        <h1 className="font-display text-4xl">Account settings</h1>
        <section className="rounded-2xl border bg-card p-5 sm:p-7">
          <h2 className="text-sm font-medium text-muted-foreground">
            Sign-in email
          </h2>
          <p className="mt-1 break-all font-semibold">{user.email}</p>
        </section>
        <details className="rounded-2xl border bg-card p-5 sm:p-7">
          <summary className="cursor-pointer font-semibold">
            Change password
          </summary>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Enter your current password, then choose a new one of at least{" "}
            {DEFAULT_PASSWORD_POLICY.minLength} characters. If chat backup is
            set up, its key is re-wrapped automatically before the password
            changes.
          </p>
          <form
            ref={passwordFormRef}
            onSubmit={handleChangePassword}
            className="mt-6 space-y-4"
          >
            <PasswordField
              id="current-password"
              label="Current password"
              value={currentPassword}
              onChange={setCurrentPassword}
              autoComplete="current-password"
              error={passwordField === "current" ? passwordError : null}
            />
            <PasswordField
              id="new-password"
              label="New password"
              value={newPassword}
              onChange={setNewPassword}
              autoComplete="new-password"
              minLength={DEFAULT_PASSWORD_POLICY.minLength}
              maxLength={DEFAULT_PASSWORD_POLICY.maxLength}
              error={passwordField === "new" ? passwordError : null}
            />
            <div className="sm:pl-[12rem]">
              <PasswordStrength
                value={newPassword}
                email={user?.email}
                name={user?.name}
              />
            </div>
            <PasswordField
              id="confirm-password"
              label="Confirm new password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              minLength={DEFAULT_PASSWORD_POLICY.minLength}
              maxLength={DEFAULT_PASSWORD_POLICY.maxLength}
              error={passwordField === "confirm" ? passwordError : null}
            />

            {passwordError && !passwordField && (
              <p
                className="text-xs font-semibold text-destructive"
                role="alert"
              >
                {passwordError}
              </p>
            )}

            <div className="flex flex-col gap-3 border-t border-border/60 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs leading-relaxed text-muted-foreground sm:max-w-xs">
                You stay signed in here. Other devices keep working until their
                session expires.
              </p>
              <Button
                type="submit"
                disabled={passwordBusy}
                className="h-11 w-full shrink-0 rounded-xl px-5 text-sm font-semibold sm:w-auto"
              >
                {passwordBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                Update password
              </Button>
            </div>
          </form>
        </details>
        <ChatRecoverySettings />
        <details className="rounded-2xl border bg-card p-5 sm:p-7">
          <summary className="cursor-pointer font-semibold">
            Blocked travellers
            {blocksStatus === "ready" && " · " + blocks.length}
          </summary>
          {blocksStatus === "loading" ? (
            <p role="status">Loading blocked travellers…</p>
          ) : blocksStatus === "error" ? (
            <div role="alert">
              Couldn’t load blocked travellers.{" "}
              <Button variant="link" onClick={() => retry((n) => n + 1)}>
                Retry
              </Button>
            </div>
          ) : !blocks.length ? (
            <p className="mt-3 text-sm text-muted-foreground">
              You haven’t blocked anyone.
            </p>
          ) : (
            <>
              <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                These accounts cannot send you join requests on any of your
                published trips. You won’t see each other’s fellowship
                invitations while signed in. You can still read each other’s
                messages in shared groups.
              </p>
              <div className="mt-4 space-y-2">
                {blocks.map((block) => (
                  <div
                    key={block.userId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/30 p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar className="h-9 w-9 shrink-0">
                        {avatarSrc(block.avatarUrl) && (
                          <AvatarImage
                            src={avatarSrc(block.avatarUrl)}
                            alt={block.label}
                          />
                        )}
                        <AvatarFallback className="bg-primary/10 text-xs font-bold text-primary">
                          {block.label.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {block.label}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {block.handle
                            ? `@${block.handle}`
                            : "Blocked account"}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={blocksBusy === block.userId}
                      onClick={() => void handleUnblock(block)}
                      className="h-11 shrink-0 gap-1 rounded-lg px-2.5 text-xs font-semibold"
                    >
                      {blocksBusy === block.userId && (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      )}
                      Unblock
                    </Button>
                  </div>
                ))}
              </div>
            </>
          )}
        </details>
        {/* Delete account (C-08 / D-F) --------------------------------------
            Deletion is a support-queue request, not an instant purge: the
            owner keeps full access until a human confirms by email. */}
        <section className="mt-8 rounded-2xl border border-destructive/25 bg-card p-5 shadow-xs sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-destructive/10 text-destructive">
                <Trash2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-1">
                <h2 className="font-display text-xl font-semibold tracking-tight text-foreground">
                  Delete account
                </h2>
                {pendingDeletion ? (
                  <>
                    <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                      Your request from{" "}
                      {formatDate(pendingDeletion.requestedAt)} is with our
                      support team. You keep full access until we reply by email
                      within two business days.
                    </p>
                    <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-destructive">
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      Request pending
                    </p>
                  </>
                ) : (
                  <>
                    {rejectedDeletion ? (
                      <p className="max-w-2xl text-xs font-semibold leading-relaxed text-foreground">
                        We declined your request from{" "}
                        {formatDate(rejectedDeletion.requestedAt)}
                        {rejectedDeletion.reviewedAt
                          ? ` on ${formatDate(rejectedDeletion.reviewedAt)}`
                          : ""}
                        . Our email explains why. You can send a new request.
                      </p>
                    ) : null}
                    <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                      This removes your profile, the trips only you are on and
                      every page you've shared. Shared trips you own pass to
                      another member. It is handled by our support team, so
                      nothing changes today — you keep full access until we reply
                      by email within two business days.
                    </p>
                  </>
                )}
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(pendingDeletion)}
              onClick={() => {
                setDeletionError(null);
                setDeletionOpen(true);
              }}
              className="h-10 w-full shrink-0 rounded-xl border-destructive/40 text-xs font-semibold text-destructive hover:bg-destructive/5 hover:text-destructive sm:w-auto disabled:text-muted-foreground"
            >
              {pendingDeletion ? "Request pending" : "Delete account"}
            </Button>
          </div>
        </section>

        <ConfirmDestructive
          open={deletionOpen}
          onOpenChange={(next) => {
            if (!next && deletionBusy) return;
            setDeletionOpen(next);
            if (!next) setDeletionError(null);
          }}
          title="Request account deletion?"
          description="Our support team reviews your request before deleting anything. We'll reply by email within two business days, and you keep full access until then."
          confirmLabel="Send deletion request"
          onConfirm={handleRequestDeletion}
          busy={deletionBusy}
          error={deletionError}
          detail={
            <>
              The request covers{" "}
              <span className="font-semibold">{user?.email}</span>, the trips
              only you are on and every public page you've shared.
            </>
          }
          typedConfirmation={{
            phrase: user?.email ?? "",
            label: "Type your email to confirm",
            placeholder: user?.email ?? "you@example.com",
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="deletion-reason" className="text-xs font-semibold">
              Why are you leaving?{" "}
              <span className="font-normal text-muted-foreground">
                (optional)
              </span>
            </Label>
            <Textarea
              id="deletion-reason"
              name="deletionReason"
              rows={3}
              maxLength={500}
              value={deletionReason}
              onChange={(event) => setDeletionReason(event.target.value)}
              placeholder="Tell us what went wrong — it helps us fix it."
              disabled={deletionBusy}
            />
          </div>
        </ConfirmDestructive>
      </main>
    </div>
  );
}
