import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Building2,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  UserRound,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordStrength } from '@/components/auth/PasswordStrength';
import { useAgencyAuth } from '@/context/AgencyAuthContext';
import { DEFAULT_PASSWORD_POLICY } from '@/lib/passwordPolicy';
import { api } from '@/services/api';
import { toast } from 'sonner';

interface ActivationPreview {
  agencyName: string;
  workspace: string;
  email: string;
  expiresAt: string;
}

/**
 * `/agency/activate/:token` (Phase 31 / Issue #18).
 *
 * Single-use, time-limited partner owner activation. No reusable password is
 * ever emailed or stored; the owner picks their own password here and lands in
 * the agency workspace guided to preview their profile and publish their first
 * trip or event.
 */
const AgencyActivate: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { applySession } = useAgencyAuth();

  const [preview, setPreview] = useState<ActivationPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('This activation link is invalid or has expired.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .previewAgencyActivation(token)
      .then((result) => {
        if (cancelled) return;
        setPreview(result.activation);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : 'This activation link is invalid or has expired.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!token || !preview || submitting) return;
    setFormError(null);

    if (!password) {
      setFormError('Choose a password for your workspace account.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('The passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await api.activateAgencyAccount(token, {
        password,
        ...(name.trim() ? { name: name.trim() } : {}),
      });
      applySession(result);
      toast.success('Workspace activated. Welcome aboard.');
      navigate('/agency?welcome=1', { replace: true });
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : 'Could not activate your workspace. Request a fresh link if this one expired.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen place-items-center bg-background px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-agency-line bg-agency-panel p-6 shadow-sm sm:p-8">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-agency-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Checking your activation link…
          </div>
        ) : error || !preview ? (
          <div className="space-y-4 text-center">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-destructive/10 text-destructive-ink">
              <XCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-agency-ink">
              Activation link unavailable
            </h1>
            <p className="text-sm leading-6 text-agency-muted">
              {error || 'This link may have expired or already been used.'}
            </p>
            <p className="text-xs text-agency-muted">
              Ask your waytowalk contact to resend a fresh activation link, or sign in if you already activated your account.
            </p>
            <Button asChild variant="outline" className="w-full rounded-xl">
              <Link to="/agency/login">Go to workspace sign in</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-agency-accent-soft text-agency-accent-ink">
                <Building2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-agency-ink">
                Activate {preview.agencyName}
              </h1>
              <p className="text-xs text-agency-muted">
                Workspace <span className="font-semibold text-agency-ink">{preview.workspace}</span> · link expires{' '}
                {new Date(preview.expiresAt).toLocaleString()}
              </p>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-agency-line bg-agency-soft/60 px-3 py-2 text-xs text-agency-muted">
              <Mail className="h-4 w-4 shrink-0 text-agency-accent-ink" aria-hidden="true" />
              <span className="truncate">{preview.email}</span>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="activate-name" className="text-xs font-semibold">
                Your name (optional)
              </Label>
              <div className="relative">
                <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="activate-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={40}
                  autoComplete="name"
                  placeholder="e.g. Asha Rao"
                  disabled={submitting}
                  className="h-11 rounded-xl pl-9"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="activate-password" className="text-xs font-semibold">
                Choose a password
              </Label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input
                  id="activate-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="new-password"
                  maxLength={DEFAULT_PASSWORD_POLICY.maxLength}
                  disabled={submitting}
                  className="h-11 rounded-xl pl-9"
                />
              </div>
              <PasswordStrength
                value={password}
                email={preview.email}
                name={name}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="activate-confirm" className="text-xs font-semibold">
                Confirm password
              </Label>
              <Input
                id="activate-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                disabled={submitting}
                className="h-11 rounded-xl"
              />
            </div>

            {formError && (
              <p
                role="alert"
                className="rounded-xl border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs font-semibold text-destructive"
              >
                {formError}
              </p>
            )}

            <Button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-xl bg-agency-accent text-agency-accent-foreground hover:bg-agency-accent/90"
            >
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Activating workspace…
                </>
              ) : (
                'Activate workspace'
              )}
            </Button>

            <p className="flex items-start gap-2 text-xs leading-4 text-agency-muted">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-agency-accent-ink" aria-hidden="true" />
              This link works once. Your agency identity stays separate from any personal waytowalk account.
            </p>
          </form>
        )}
      </div>
    </div>
  );
};

export default AgencyActivate;
