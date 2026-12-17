import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileDown,
  FileText,
  History,
  LayoutTemplate,
  Link2,
  Loader2,
  Lock,
  Receipt,
  RefreshCw,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import PdfDocumentViewer from '@/components/agency/PdfDocumentViewer';
import { ReadableProposal } from '@/components/agency/ReadableProposal';
import { API_BASE_URL } from '@/config';
import { useAgency } from '@/context/AgencyContext';
import { formatAgencyDate } from '@/lib/agency';
import { formatDateOnly } from '@/lib/date';
import { base64PdfToBytes } from '@/lib/pdfjs';
import { defaultClientProposalDesign } from '@/lib/templates';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/services/api';
import type {
  AgencyExport,
  AgencyExportPreview,
  AgencyExportStatus,
  AgencyProposalLink,
  AgencyQuote,
  AgencyTemplate,
  QuoteStatus,
} from '@/types';
import { toast } from 'sonner';

const EXPORT_POLL_MS = 2500;

const exportStatusLabel: Record<AgencyExportStatus, string> = {
  queued: 'Queued',
  rendering: 'Rendering',
  ready: 'Ready',
  failed: 'Failed',
};

const exportStatusClass: Record<AgencyExportStatus, string> = {
  queued:
    'border-border bg-muted text-muted-foreground dark:bg-background/60',
  rendering:
    'border-info/30 bg-info/10 text-info-ink dark:border-info/40 dark:bg-info/20',
  ready:
    'border-agency-accent/30 bg-agency-accent-soft text-agency-accent-ink',
  failed:
    'border-destructive/30 bg-destructive/10 text-destructive-ink dark:border-destructive/40 dark:bg-destructive/20',
};

const quoteStatusLabel: Record<QuoteStatus, string> = {
  draft: 'Draft',
  sent: 'Sent',
  accepted: 'Accepted',
  expired: 'Expired',
  cancelled: 'Cancelled',
};

const quoteStatusClass: Record<QuoteStatus, string> = {
  draft:
    'border-border bg-muted text-muted-foreground dark:bg-background/60',
  sent: 'border-info/30 bg-info/10 text-info-ink dark:border-info/40 dark:bg-info/20',
  accepted:
    'border-agency-accent/30 bg-agency-accent-soft text-agency-accent-ink',
  expired:
    'border-warning/30 bg-warning/10 text-warning-ink dark:border-warning/40 dark:bg-warning/20',
  cancelled:
    'border-destructive/30 bg-destructive/10 text-destructive-ink dark:border-destructive/40 dark:bg-destructive/20',
};

const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

function formatMoney(amount: number | undefined, currency: string): string {
  if (amount == null || !Number.isFinite(amount)) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function downloadName(job: AgencyExport): string {
  const base = job.quoteNumber
    ? `${job.quoteNumber}-v${job.quoteVersion ?? 1}`
    : `itinerary-${job.tripId}`;
  return `${base.replace(/[^a-z0-9._-]+/gi, '-').slice(0, 80)}.pdf`;
}

function absoluteExportUrl(path: string): string {
  if (/^https?:\/\//i.test(API_BASE_URL)) {
    return `${API_BASE_URL.replace(/\/+$/, '')}${path}`;
  }
  return new URL(`${API_BASE_URL}${path}`, window.location.origin).toString();
}

interface AgencyExportPanelProps {
  agencyId: string;
  tripId: string;
  tripTitle: string;
  /** A8: archived trips are read-only — new previews/exports are blocked,
   *  but existing jobs stay downloadable and retryable. */
  archived?: boolean;
  active: boolean;
  onEditItinerary: (day?: number) => void;
  onOpenQuoteTab: () => void;
}

/**
 * A5: proposal exports. The server renders the real document and stores the
 * PDF privately, so this panel only chooses a template, confirms the pinned
 * quote and polls the resulting job; the iframe preview uses the same renderer.
 */
const AgencyExportPanel: React.FC<AgencyExportPanelProps> = ({
  agencyId,
  tripId,
  tripTitle,
  archived = false,
  active,
  onEditItinerary,
  onOpenQuoteTab,
}) => {
  const { activeAgency, canManage } = useAgency();
  const canPlan = canManage || activeAgency?.role === 'planner';
  const canAdmin = canManage;

  const [templates, setTemplates] = useState<AgencyTemplate[]>([]);
  const [exports, setExports] = useState<AgencyExport[]>([]);
  const [quote, setQuote] = useState<AgencyQuote | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<AgencyExportPreview | null>(null);
  const [showPdfLayout, setShowPdfLayout] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [featuredExportId, setFeaturedExportId] = useState<string | null>(null);
  const pdfStatusRef = useRef<HTMLDivElement>(null);
  const focusPdfStatus = useRef(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [shares, setShares] = useState<AgencyProposalLink[]>([]);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [markingSentId, setMarkingSentId] = useState<string | null>(null);
  const [createdShare, setCreatedShare] = useState<{
    url: string;
    quoteNumber: string | null;
  } | null>(null);
  const clientLinks = useRef(new Map<string, { url: string; link: AgencyProposalLink }>());

  const readProposal = Boolean(preview?.readableProposal && !showPdfLayout);
  const previewPdfBytes = useMemo(
    () => (!readProposal && preview?.pdf ? base64PdfToBytes(preview.pdf) : null),
    [preview?.pdf, readProposal]
  );

  const requestRef = useRef(0);
  const previewRequestRef = useRef(0);
  const exportStatusRef = useRef<Map<string, AgencyExportStatus>>(new Map());
  const exportMutationRef = useRef(0);

  const applyExports = useCallback(
    (items: AgencyExport[], notify: boolean) => {
      const previous = exportStatusRef.current;
      const next = new Map<string, AgencyExportStatus>();
      for (const item of items) {
        next.set(item._id, item.status);
        const before = previous.get(item._id);
        if (notify && before && before !== item.status) {
          if (item.status === 'ready') {
            toast.success(
              `${item.templateName || 'Your export'} is ready to download.`
            );
          } else if (item.status === 'failed') {
            toast.error(
              `${item.templateName || 'Your export'} could not be generated.`
            );
          }
        }
      }
      exportStatusRef.current = next;
      setExports(items);
    },
    []
  );

  const loadData = useCallback(async () => {
    const requestId = ++requestRef.current;
    const mutation = exportMutationRef.current;
    previewRequestRef.current += 1;
    setLoading(true);
    setLoadError(null);
    setPreview(null);
    setShowPdfLayout(false);
    setPreviewError(null);
    setPreviewLoading(false);
    setGenerationError(null);
    try {
      const [exportsResult, templatesResult, quoteResult, sharesResult] =
        await Promise.all([
          api.getAgencyExports(agencyId, tripId),
          canPlan
            ? api.getAgencyTemplates(agencyId)
            : Promise.resolve({ success: true, templates: [] as AgencyTemplate[] }),
          canPlan
            ? api.getAgencyQuote(agencyId, tripId)
            : Promise.resolve({ success: true, quote: null as AgencyQuote | null }),
          api.getAgencyProposalLinks(agencyId, tripId),
        ]);
      if (requestId !== requestRef.current) return;

      if (mutation === exportMutationRef.current) applyExports(exportsResult.exports || [], false);
      setTemplates(templatesResult.templates || []);
      setQuote(quoteResult.quote ?? null);
      // In-app proposals belong to the quote panel, not this PDF-share list.
      setShares(
        (sharesResult.links || []).filter((link) => link.kind !== 'live')
      );
      for (const [jobId, cached] of clientLinks.current) {
        if (!sharesResult.links?.some((link) => link._id === cached.link._id && !link.revokedAt)) {
          clientLinks.current.delete(jobId);
        }
      }

      const available = (templatesResult.templates || []).filter(
        (template) => template.audience !== 'internal' || canAdmin
      );
      setSelectedTemplateId((current) => {
        if (current && available.some((template) => template._id === current)) {
          return current;
        }
        return defaultClientProposalDesign(available)?._id ?? null;
      });
    } catch (error) {
      if (requestId !== requestRef.current) return;
      setLoadError(
        errorMessage(error, 'Could not load the export workspace.')
      );
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [agencyId, tripId, canPlan, canAdmin, applyExports]);

  useEffect(() => {
    if (!active) return;
    void loadData();
    return () => {
      requestRef.current += 1;
      previewRequestRef.current += 1;
    };
  }, [active, loadData]);

  const hasActiveExports = useMemo(
    () =>
      exports.some(
        (item) => item.status === 'queued' || item.status === 'rendering'
      ),
    [exports]
  );

  useEffect(() => {
    if (!hasActiveExports) return;
    let cancelled = false;
    let timer = 0;

    const poll = async () => {
      const mutation = exportMutationRef.current;
      try {
        const result = await api.getAgencyExports(agencyId, tripId);
        if (cancelled) return;
        if (mutation === exportMutationRef.current) {
          applyExports(result.exports || [], true);
        }
      } catch {
        /* Keep polling: a transient list error must not strand a render. */
      }
      if (!cancelled) {
        timer = window.setTimeout(() => void poll(), EXPORT_POLL_MS);
      }
    };

    timer = window.setTimeout(() => void poll(), EXPORT_POLL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [hasActiveExports, agencyId, tripId, applyExports]);

  const visibleTemplates = useMemo(
    () =>
      templates.filter(
        (template) => template.audience !== 'internal' || canAdmin
      ),
    [templates, canAdmin]
  );

  const selectedTemplate =
    visibleTemplates.find((template) => template._id === selectedTemplateId) ??
    null;
  const featuredExport = exports.find((job) => job._id === featuredExportId) ??
    exports.find((job) => job.audience === (selectedTemplate?.audience ?? 'client'));

  const clientQuoteBlockedReason = !quote
    ? 'Add a quote to include pricing in this client proposal.'
    : quote.status === 'cancelled'
      ? 'This quote was cancelled. Create a new quote version before exporting it.'
      : null;

  const archivedBlockedReason = archived
    ? 'This trip is archived. Unarchive it before generating new exports.'
    : null;

  const generationBlocked =
    Boolean(archived) ||
    !selectedTemplate ||
    (selectedTemplate.audience === 'client' &&
      clientQuoteBlockedReason !== null);

  const previewMatchesSelection = Boolean(
    preview && selectedTemplate && preview.template._id === selectedTemplate._id
  );

  const canGenerate = Boolean(
    canPlan && previewMatchesSelection && !generationBlocked && !generating && !previewLoading
  );

  const watermark =
    preview?.audience === 'client' &&
    preview.quote &&
    (preview.quote.status === 'draft' || preview.quote.status === 'expired')
      ? preview.quote.status === 'draft'
        ? 'This quote is still a draft. The PDF will carry a DRAFT watermark.'
        : 'This quote has expired. The PDF will carry an EXPIRED watermark.'
      : null;

  const selectTemplate = (template: AgencyTemplate) => {
    if (template._id === selectedTemplateId) return;
    previewRequestRef.current += 1;
    setSelectedTemplateId(template._id);
    setFeaturedExportId(null);
    setPreview(null);
    setShowPdfLayout(false);
    setPreviewError(null);
    setPreviewLoading(false);
  };

  const handlePreview = async () => {
    if (!selectedTemplate || generationBlocked || previewLoading) return;
    const requestId = ++previewRequestRef.current;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const result = await api.previewAgencyExport(agencyId, tripId, {
        templateId: selectedTemplate._id,
        ...(quote ? { quoteId: quote._id } : {}),
      });
      if (requestId !== previewRequestRef.current) return;
      setPreview(result.preview);
    } catch (error) {
      if (requestId !== previewRequestRef.current) return;
      setPreview(null);
      setPreviewError(
        errorMessage(error, 'Could not render this document preview.')
      );
    } finally {
      if (requestId === previewRequestRef.current) setPreviewLoading(false);
    }
  };

  const handleGenerate = async () => {
    if (!canGenerate || !preview) return;
    setGenerating(true);
    setGenerationError(null);
    try {
      const result = await api.createAgencyExport(agencyId, tripId, {
        templateId: preview.template._id,
        quoteId: preview.quote?._id ?? null,
        expectedTemplateVersion: preview.template.version,
        expectedQuoteUpdatedAt: preview.quote?.updatedAt ?? null,
      });
      exportMutationRef.current += 1;
      focusPdfStatus.current = true;
      setConfirmOpen(false);
      setFeaturedExportId(result.export._id);
      setExports((prev) => [
        result.export,
        ...prev.filter((job) => job._id !== result.export._id),
      ]);
      exportStatusRef.current.set(result.export._id, result.export.status);
      toast.success(result.message || 'Your export is being prepared.');
    } catch (error) {
      const message = errorMessage(error, 'Could not start the export.');
      if (error instanceof ApiError && error.status === 409) {
        setConfirmOpen(false);
        await loadData();
        setPreviewError(message);
      } else {
        setGenerationError(message);
      }
    } finally {
      setGenerating(false);
    }
  };

  const handleRetry = async (job: AgencyExport) => {
    setRetryingId(job._id);
    try {
      const result = await api.retryAgencyExport(agencyId, tripId, job._id);
      exportMutationRef.current += 1;
      setFeaturedExportId(result.export._id);
      setExports((prev) =>
        prev.map((item) => (item._id === job._id ? result.export : item))
      );
      exportStatusRef.current.set(result.export._id, result.export.status);
      toast.success(result.message || 'Retrying your export.');
    } catch (error) {
      toast.error(errorMessage(error, 'Could not retry this export.'));
    } finally {
      setRetryingId(null);
    }
  };

  const handleDownload = async (job: AgencyExport) => {
    if (!job.downloadUrl) return;
    setDownloadingId(job._id);
    try {
      let blob: Blob;
      try {
        blob = await api.downloadAgencyExport(job.downloadUrl);
      } catch (error) {
        if (!(error instanceof ApiError) || ![401, 403, 410].includes(error.status)) throw error;
        const result = await api.getAgencyExports(agencyId, tripId);
        const fresh = result.exports.find((item) => item._id === job._id);
        if (fresh) setExports((items) => items.map((item) => item._id === fresh._id ? fresh : item));
        if (!fresh?.downloadUrl || fresh.expired) throw error;
        blob = await api.downloadAgencyExport(fresh.downloadUrl);
      }
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = downloadName(job);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
      toast.success('Download started.');
    } catch (error) {
      toast.error(errorMessage(error, 'Could not download that export.'));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCopyLink = async (job: AgencyExport) => {
    if (!job.downloadUrl) return;
    try {
      await navigator.clipboard.writeText(
        absoluteExportUrl(job.downloadUrl)
      );
      toast.success('Staff link copied. It expires in 10 minutes.');
    } catch {
      toast.error('Could not copy the link. Use Download instead.');
    }
  };

  const handleCreateShare = async (job: AgencyExport) => {
    setSharingId(job._id);
    try {
      let result = clientLinks.current.get(job._id);
      if (!result || new Date(result.link.expiresAt).getTime() <= Date.now()) {
        result = await api.createAgencyProposalLink(agencyId, tripId, job._id);
        clientLinks.current.set(job._id, result);
        const { link } = result;
        setShares((links) => [link, ...links.filter((item) => item._id !== link._id)]);
      }
      try {
        await navigator.clipboard.writeText(result.url);
        toast.success(result.link.externalSentAt ? 'Client link copied.' : 'PDF link copied. Mark it sent after sharing it.');
      } catch {
        setCreatedShare({ url: result.url, quoteNumber: result.link.quoteNumber });
      }
    } catch (error) {
      toast.error(errorMessage(error, 'Could not create a share link.'));
    } finally {
      setSharingId(null);
    }
  };

  const handleCopyCreatedShare = async () => {
    if (!createdShare) return;
    try {
      await navigator.clipboard.writeText(createdShare.url);
      toast.success('Client link copied.');
    } catch {
      toast.error('Could not copy the link. Select it and copy manually.');
    }
  };

  const handleRevokeShare = async (link: AgencyProposalLink) => {
    setRevokingId(link._id);
    try {
      await api.revokeAgencyProposalLink(agencyId, tripId, link._id);
      for (const [jobId, cached] of clientLinks.current) {
        if (cached.link._id === link._id) clientLinks.current.delete(jobId);
      }
      setShares((prev) =>
        prev.map((item) =>
          item._id === link._id
            ? { ...item, revokedAt: new Date().toISOString() }
            : item
        )
      );
      toast.success('Client link revoked.');
    } catch (error) {
      toast.error(errorMessage(error, 'Could not revoke that share link.'));
    } finally {
      setRevokingId(null);
    }
  };

  const handleMarkSent = async (link: AgencyProposalLink) => {
    setMarkingSentId(link._id);
    try {
      const result = await api.markAgencyProposalSentExternally(agencyId, tripId, link._id);
      setShares((items) => items.map((item) => item._id === link._id ? result.link : item));
      if (link.exportId) {
        const cached = clientLinks.current.get(link.exportId);
        if (cached?.link._id === link._id) clientLinks.current.set(link.exportId, { ...cached, link: result.link });
      }
      toast.success('External delivery recorded.');
    } catch (error) {
      toast.error(errorMessage(error, 'Could not record delivery. Try again.'));
    } finally {
      setMarkingSentId(null);
    }
  };

  if (loading) {
    return (
      <Card className="rounded-3xl border-border/70">
        <CardContent className="flex items-center justify-center gap-2 py-20 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading proposal exports...
        </CardContent>
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card className="rounded-3xl border-destructive/30 dark:border-destructive/20">
        <CardContent className="space-y-3 py-14 text-center">
          <AlertTriangle className="mx-auto h-6 w-6 text-destructive-ink" />
          <p className="text-sm text-destructive-ink">
            {loadError}
          </p>
          <Button variant="outline" size="sm" onClick={() => void loadData()}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" />
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const renderExportJob = (job: AgencyExport, featured = false) => {
    const delivery = featured && job.audience === 'client'
      ? shares.find((link) => link.exportId === job._id && !link.revokedAt && Date.parse(link.expiresAt) > Date.now())
      : undefined;
    const expired = job.expired || Date.parse(job.expiresAt) <= Date.now();
    const inProgress =
      job.status === 'queued' || job.status === 'rendering';
    return (
      <div
        key={job._id}
        className="rounded-2xl border border-border p-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-sm font-semibold">
                {job.templateName || 'Proposal'}
              </p>
              <Badge
                variant="outline"
                className="text-xs capitalize"
              >
                {job.audience}
              </Badge>
              <Badge
                role={featured ? 'status' : undefined}
                variant="outline"
                className={cn(
                  'text-xs',
                  exportStatusClass[job.status]
                )}
              >
                {inProgress ? (
                  <Loader2 className="mr-1 h-2.5 w-2.5 animate-spin" />
                ) : job.status === 'ready' ? (
                  <CheckCircle2 className="mr-1 h-2.5 w-2.5" />
                ) : job.status === 'failed' ? (
                  <AlertTriangle className="mr-1 h-2.5 w-2.5" />
                ) : null}
                {expired ? 'Expired' : exportStatusLabel[job.status]}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {job.quoteNumber
                ? `${job.quoteNumber} · v${job.quoteVersion ?? 1}`
                : 'No quote pinned'}
              {' · '}
              {formatAgencyDate(job.createdAt)}
              {job.status === 'ready' && job.bytes
                ? ` · ${formatBytes(job.bytes)}`
                : ''}
              {job.attempts > 1 ? ` · attempt ${job.attempts}` : ''}
            </p>
            {job.status === 'failed' && job.error ? (
              <p className="mt-1 text-xs text-destructive-ink">
                {job.error}
              </p>
            ) : null}
            {job.status === 'ready' && !expired ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Download available until {formatAgencyDate(job.expiresAt)}
              </p>
            ) : expired ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Past the retention window. Generate a new export to
                download again.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {job.status === 'ready' && job.downloadUrl && !expired ? (
              <>
                <Button
                  size="sm"
                  className="min-h-11"
                  variant={featured ? 'default' : 'outline'}
                  onClick={() => void handleDownload(job)}
                  disabled={downloadingId === job._id}
                >
                  {downloadingId === job._id ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Download PDF
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleCopyLink(job)}
                  title="Copy a signed staff-only link. It expires in 10 minutes."
                  aria-label="Copy staff download link"
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
                {job.audience === 'client' && canPlan ? (
                  <Button
                    size="sm"
                    className="min-h-11"
                    variant="outline"
                    onClick={() => void handleCreateShare(job)}
                    disabled={sharingId === job._id}
                    title="Copy a link the client can open without an account."
                  >
                    {sharingId === job._id ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Share2 className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Copy client link
                  </Button>
                ) : null}
              </>
            ) : null}
            {job.status === 'failed' && canPlan && !expired ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleRetry(job)}
                disabled={retryingId === job._id}
              >
                {retryingId === job._id ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                )}
                Retry
              </Button>
            ) : null}
            {delivery && (
              <>
                <Badge variant="outline">{delivery.externalSentAt ? 'Sent externally' : 'PDF link ready to send'}</Badge>
                {canPlan && !delivery.externalSentAt && (
                  <Button size="sm" variant="outline" disabled={markingSentId === delivery._id} onClick={() => void handleMarkSent(delivery)}>
                    Mark sent externally
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const latestPdfCard = featuredExport ? (
    <Card className="rounded-3xl border-border/70">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">{featuredExportId ? 'PDF status' : 'Latest generated PDF'}</CardTitle>
      </CardHeader>
      <CardContent>
        <div ref={pdfStatusRef} tabIndex={-1} aria-label="PDF status">
          {renderExportJob(featuredExport, true)}
        </div>
      </CardContent>
    </Card>
  ) : null;

  const earlierExports = exports.filter((job) => job._id !== featuredExport?._id);

  const historyCard = (
    <Card className="rounded-3xl border-border/70">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2">
            <History className="h-4 w-4" />
            Export history
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            PDFs are kept for 30 days
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {earlierExports.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
            {canPlan
              ? 'Earlier PDFs will appear here.'
              : 'No exports have been generated for this trip yet.'}
          </p>
        ) : (
          earlierExports.map((job) => renderExportJob(job))
        )}
      </CardContent>
    </Card>
  );

  const shareLinkActive = (link: AgencyProposalLink): boolean =>
    !link.revokedAt && new Date(link.expiresAt).getTime() > Date.now();

  const sharesCard = (
    <Card className="rounded-3xl border-border/70">
      <CardHeader className="pb-3">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2">
            <Link2 className="h-4 w-4" />
            Client share links
          </span>
          <span className="text-xs font-normal text-muted-foreground">
            Full links are shown only once, when created
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {shares.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
            {canPlan
              ? 'Share a ready client export to send the client a link they can view and accept without an account.'
              : 'No client share links have been created for this trip yet.'}
          </p>
        ) : (
          shares.map((link) => {
            const active = shareLinkActive(link);
            return (
              <div
                key={link._id}
                className="rounded-2xl border border-border p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold">
                        {link.quoteNumber
                          ? `${link.quoteNumber} · v${link.quoteVersion}`
                          : 'Client link'}
                      </p>
                      {link.acceptedAt ? (
                        <Badge
                          variant="outline"
                          className="border-agency-accent/30 bg-agency-accent-soft text-xs text-agency-accent-ink"
                        >
                          Accepted
                        </Badge>
                      ) : null}
                      {link.declinedAt ? (
                        <Badge
                          variant="outline"
                          className="border-destructive/30 bg-destructive/10 text-xs text-destructive-ink dark:border-destructive/40 dark:bg-destructive/20"
                        >
                          Declined
                        </Badge>
                      ) : null}
                      {link.revokedAt ? (
                        <Badge
                          variant="outline"
                          className="border-destructive/30 bg-destructive/10 text-xs text-destructive-ink dark:border-destructive/40 dark:bg-destructive/20"
                        >
                          Revoked
                        </Badge>
                      ) : active ? (
                        <Badge
                          variant="outline"
                          className="border-info/30 bg-info/10 text-xs text-info-ink dark:border-info/40 dark:bg-info/20"
                        >
                          {link.externalSentAt ? 'Sent externally' : link.deliveryPending ? 'PDF link ready to send' : 'Active'}
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="border-warning/30 bg-warning/10 text-xs text-warning-ink dark:border-warning/40 dark:bg-warning/20"
                        >
                          Expired
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      …{link.tokenHint}
                      {link.templateName ? ` · ${link.templateName}` : ''}
                      {' · created '}
                      {formatAgencyDate(link.createdAt)}
                      {' · valid until '}
                      {formatAgencyDate(link.expiresAt)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {link.viewCount} view{link.viewCount === 1 ? '' : 's'}
                      {link.lastViewedAt
                        ? ` · last viewed ${formatAgencyDate(link.lastViewedAt)}`
                        : ' · not viewed yet'}
                      {link.acceptedAt
                        ? ` · accepted ${formatAgencyDate(link.acceptedAt)}`
                        : ''}
                      {link.declinedAt
                        ? ` · declined ${formatAgencyDate(link.declinedAt)}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {active && canPlan && !link.externalSentAt && (
                      <Button size="sm" variant="outline" disabled={markingSentId === link._id} onClick={() => void handleMarkSent(link)}>
                        Mark sent externally
                      </Button>
                    )}
                    {active && canPlan ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleRevokeShare(link)}
                        disabled={revokingId === link._id}
                        title="Revoke this link. The client can no longer open it."
                      >
                        {revokingId === link._id ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Ban className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );

  if (!canPlan) {
    return (
      <div className="space-y-4">
        <Card className="rounded-3xl border-border/70">
          <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-admin-accent text-white">
                <FileText className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-xl font-semibold tracking-tight">
                  Client proposal
                </h2>
                <p className="mt-1 max-w-xl text-xs text-muted-foreground">
                  Download finished PDFs for {tripTitle}. Generating new
                  documents is limited to planners and admins.
                </p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="gap-1 text-xs text-muted-foreground"
            >
              <Lock className="h-3 w-3" />
              Read-only
            </Badge>
          </CardContent>
        </Card>
        {latestPdfCard}
        {historyCard}
        {sharesCard}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="rounded-3xl border-border/70">
        <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-admin-accent text-white">
              <FileText className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-xl font-semibold tracking-tight">
                Client proposal
              </h2>
              <p className="mt-1 max-w-xl text-xs text-muted-foreground">
                Preview and generate a branded PDF for {tripTitle}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {canAdmin ? (
              <Button asChild variant="outline" size="sm">
                <Link to="/agency/templates">
                  <LayoutTemplate className="mr-1.5 h-3.5 w-3.5" />
                  Manage templates
                </Link>
              </Button>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void loadData()}
              aria-label="Reload proposal"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {latestPdfCard}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="space-y-4">
          <Card className="rounded-3xl border-border/70">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4" />
                Proposal design
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {visibleTemplates.length === 0 ? (
                <div className="space-y-2 rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                  <p>No active export templates are available yet.</p>
                  {canAdmin ? (
                    <Button asChild variant="outline" size="sm">
                      <Link to="/agency/templates">
                        <LayoutTemplate className="mr-1.5 h-3.5 w-3.5" />
                        Set up templates
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ) : (
                <select
                  aria-label="Proposal design"
                  value={selectedTemplateId ?? ''}
                  onChange={(event) => {
                    const next = visibleTemplates.find((item) => item._id === event.target.value);
                    if (next) selectTemplate(next);
                  }}
                  className="min-h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {!selectedTemplate && <option value="" disabled>Choose a design</option>}
                  {(['client', 'internal'] as const).map((audience) => {
                    const designs = visibleTemplates.filter((design) => design.audience === audience);
                    return designs.length > 0 && (
                      <optgroup key={audience} label={audience === 'client' ? 'Client designs' : 'Internal designs'}>
                        {designs.map((design) => (
                          <option key={design._id} value={design._id}>
                            {design.name}{design.isDefault ? ' (default)' : ''}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              )}
              {!canAdmin ? (
                <p className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
                  <Lock className="h-3 w-3" />
                  Internal summaries can only be generated by an admin.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="rounded-3xl border-border/70">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Receipt className="h-4 w-4" />
                Quote and pricing
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {quote ? (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="font-mono text-xs">
                      {quote.number}
                    </Badge>
                    <Badge variant="outline" className="text-xs">
                      v{quote.version}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-xs',
                        quoteStatusClass[quote.status]
                      )}
                    >
                      {quoteStatusLabel[quote.status]}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      Valid until {formatDateOnly(quote.validUntil)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-muted p-2.5 dark:bg-background/60">
                      <span className="text-overline text-muted-foreground">
                        Total
                      </span>
                      <p className="mt-0.5 text-sm font-semibold">
                        {formatMoney(quote.total, quote.currency)}
                      </p>
                    </div>
                    <div className="rounded-xl bg-muted p-2.5 dark:bg-background/60">
                      <span className="text-overline text-muted-foreground">
                        Per person
                      </span>
                      <p className="mt-0.5 text-sm font-semibold">
                        {formatMoney(quote.perPerson, quote.currency)}
                      </p>
                    </div>
                  </div>
                  {quote.status === 'draft' ||
                  quote.status === 'expired' ||
                  quote.status === 'cancelled' ? (
                    <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 p-2.5 text-xs text-warning-ink dark:border-warning/20 dark:bg-warning/30">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {quote.status === 'cancelled'
                          ? 'A cancelled quote cannot be exported. Create a new quote version first.'
                          : quote.status === 'draft'
                            ? 'This quote is still a draft. A client proposal will carry a DRAFT watermark.'
                            : 'This quote has expired. A client proposal will carry an EXPIRED watermark.'}
                      </span>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="space-y-2 rounded-xl border border-dashed border-border p-3 text-center">
                  <p className="text-xs text-muted-foreground">
                    No quote for this trip yet. A client proposal needs a priced
                    quote before it can be exported.
                  </p>
                  <Button variant="outline" size="sm" onClick={onOpenQuoteTab} disabled={archived || selectedTemplate?.audience === 'internal'}>
                    <Receipt className="mr-1.5 h-3.5 w-3.5" />
                    Create quote
                  </Button>
                </div>
              )}
              {quote?.status === 'cancelled' && !archived && selectedTemplate?.audience !== 'internal' ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onOpenQuoteTab}
                  className="w-full"
                >
                  <Receipt className="mr-1.5 h-3.5 w-3.5" />
                  Revise quote
                </Button>
              ) : null}
              <p className="text-xs text-muted-foreground">
                The export pins this quote version. Later edits create a new
                quote version and do not change this document.
              </p>
            </CardContent>
          </Card>
        </div>

        <Card className="overflow-hidden rounded-3xl border-border/70">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Eye className="h-4 w-4" />
              Live preview
              {preview ? (
                <Badge variant="outline" className="text-xs">
                  {preview.pageCount}{' '}
                  {preview.pageCount === 1 ? 'page' : 'pages'}
                </Badge>
              ) : null}
            </CardTitle>
            {!generationBlocked && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11"
                onClick={() => void handlePreview()}
                aria-disabled={previewLoading}
              >
                {previewLoading ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                )}
                {preview ? 'Refresh preview' : 'Preview proposal'}
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3 p-4 pt-0">
            <p role="status" aria-atomic="true" className="sr-only">
              {previewLoading ? 'Preparing proposal preview.' : preview ? 'Proposal preview ready.' : ''}
            </p>
            {generationBlocked ? (
              <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 p-2.5 text-xs text-warning-ink dark:border-warning/20 dark:bg-warning/30">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {archivedBlockedReason ??
                    clientQuoteBlockedReason ??
                    'Choose a template before previewing an export.'}
                </span>
              </div>
            ) : null}

            {previewError ? (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive-ink dark:border-destructive/20 dark:bg-destructive/30">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{previewError}</span>
              </div>
            ) : null}

            {preview ? (
              <>
                {Boolean(preview.overflowWarnings?.length) && (
                  <div role="status" className="space-y-2 rounded-xl border border-warning/30 bg-warning/10 p-3 text-sm text-warning-ink">
                    <p className="font-semibold">Some text won’t fit in this PDF</p>
                    <ul className="space-y-2">
                      {preview.overflowWarnings?.map((warning) => {
                        const layout = new URLSearchParams({
                          editDesign: preview.template._id,
                          version: String(preview.template.version),
                          page: String(warning.templatePage),
                          slot: warning.slotId,
                        });
                        return (
                          <li key={`${warning.page}-${warning.slotId}`} className="flex flex-wrap items-center gap-2">
                            <span>Page {warning.page}{warning.day ? ` · Day ${warning.day}` : ''} · {warning.field}</span>
                            <Button type="button" size="sm" variant="outline" onClick={() => {
                              if (warning.token.startsWith('quote.')) onOpenQuoteTab();
                              else onEditItinerary(warning.day);
                            }}>
                              {warning.token.startsWith('quote.') ? 'Open quote' : warning.day ? `Edit Day ${warning.day}` : 'Open itinerary'}
                            </Button>
                            {canAdmin && (
                              <Button size="sm" variant="outline" asChild>
                                <Link to={`/agency/templates?${layout}`}>Edit template field</Link>
                              </Button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                <div className="space-y-2">
                  {watermark ? (
                    <p className="flex items-start gap-1.5 text-xs text-warning-ink">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      {watermark}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      {preview.template.name} · v{preview.template.version}
                      {preview.quote
                        ? ` · ${preview.quote.number} v${preview.quote.version}`
                        : ' · no quote pinned'}
                    </p>
                    <Button
                      size="sm"
                      className="min-h-11 bg-agency-accent hover:bg-agency-accent/90"
                      onClick={() => setConfirmOpen(true)}
                      disabled={!canGenerate}
                    >
                      <FileDown className="mr-1.5 h-3.5 w-3.5" />
                      Generate PDF
                    </Button>
                  </div>
                </div>
                {preview.readableProposal && (
                  <div role="group" aria-label="Proposal preview format" className="flex flex-wrap gap-2">
                    <Button type="button" variant={readProposal ? 'secondary' : 'outline'} className="min-h-11" aria-pressed={readProposal} onClick={() => setShowPdfLayout(false)}>
                      Read proposal
                    </Button>
                    <Button type="button" variant={readProposal ? 'outline' : 'secondary'} className="min-h-11" aria-pressed={!readProposal} onClick={() => setShowPdfLayout(true)}>
                      PDF layout
                    </Button>
                  </div>
                )}
                {readProposal && preview.readableProposal ? (
                  <ReadableProposal proposal={preview.readableProposal} />
                ) : preview.engine === 'pdf-background' ? (
                  <PdfDocumentViewer
                    source={previewPdfBytes}
                    title={preview.template.name}
                    className="h-[560px]"
                  />
                ) : (
                  <iframe
                    title={`${preview.template.name} preview`}
                    srcDoc={preview.html ?? ''}
                    sandbox=""
                    className="h-[560px] w-full rounded-2xl border border-border bg-white"
                  />
                )}
              </>
            ) : !generationBlocked ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                {previewLoading ? 'Preparing preview…' : 'Preview the itinerary and quote before generating a PDF.'}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {historyCard}
      {sharesCard}

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!generating) setConfirmOpen(open);
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto" onCloseAutoFocus={(event) => {
          if (!focusPdfStatus.current) return;
          focusPdfStatus.current = false;
          if (pdfStatusRef.current) {
            event.preventDefault();
            pdfStatusRef.current.focus();
          }
        }}>
          <DialogHeader>
            <DialogTitle>Generate this proposal?</DialogTitle>
            <DialogDescription>
              The PDF is rendered on the server and kept privately for 30 days.
              Download or share it here when it is ready.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-2xl border border-border p-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">
                Template
              </span>
              <span className="text-right font-medium">
                {preview?.template.name}
                {preview ? ` · v${preview.template.version}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">
                Audience
              </span>
              <span className="font-medium capitalize">
                {preview?.audience}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Quote</span>
              <span className="text-right font-medium">
                {preview?.quote
                  ? `${preview.quote.number} · v${preview.quote.version} · ${quoteStatusLabel[preview.quote.status]}`
                  : 'No quote pinned'}
              </span>
            </div>
            {preview?.quote ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">
                  Total
                </span>
                <span className="font-medium">
                  {formatMoney(preview.quote.total, preview.quote.currency)}
                </span>
              </div>
            ) : null}
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted-foreground">Pages</span>
              <span className="font-medium">{preview?.pageCount}</span>
            </div>
            {watermark ? (
              <p className="flex items-start gap-1.5 rounded-lg bg-warning/10 p-2 text-xs text-warning-ink dark:bg-warning/30">
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                {watermark}
              </p>
            ) : null}
          </div>
          {generationError && <p role="alert" className="text-sm text-destructive">{generationError}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={generating}
            >
              Cancel
            </Button>
            <Button
              className="bg-agency-accent hover:bg-agency-accent/90"
              onClick={() => void handleGenerate()}
              disabled={!canGenerate}
            >
              {generating ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileDown className="mr-1.5 h-3.5 w-3.5" />
              )}
              Generate PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(createdShare)}
        onOpenChange={(open) => {
          if (!open) setCreatedShare(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Client link</DialogTitle>
            <DialogDescription>
              Send this link to the client
              {createdShare?.quoteNumber
                ? ` for ${createdShare.quoteNumber}`
                : ''}
              . They can view the proposal without an account.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-muted p-3 dark:bg-background/60">
              <Input
                aria-label="Client proposal link"
                readOnly
                value={createdShare?.url ?? ''}
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleCopyCreatedShare()}
                className="shrink-0"
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" />
                Copy
              </Button>
            </div>
            <p className="flex items-start gap-1.5 text-xs text-warning-ink">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Anyone with this link can open the proposal.
              </span>
            </p>
          </div>
          <DialogFooter>
            <Button onClick={() => setCreatedShare(null)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AgencyExportPanel;
