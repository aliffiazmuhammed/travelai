import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Code2,
  FileText,
  FileType2,
  LayoutTemplate,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  Star,
  Upload,
} from 'lucide-react';
import { AgencyPageHeader } from '@/components/agency/AgencyPageHeader';
import { BuiltinProposalSetup } from '@/components/agency/BuiltinProposalSetup';
import { AdminPagination } from '@/components/admin/AdminPagination';
import { AgencySegmented } from '@/components/agency/AgencySegmented';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import PdfLayoutMapperDialog from '@/components/agency/PdfLayoutMapperDialog';
import PdfTemplateLayoutEditorDialog from '@/components/agency/PdfTemplateLayoutEditorDialog';
import PdfTemplateUploadDialog, {
  type PdfTemplateDraft,
} from '@/components/agency/PdfTemplateUploadDialog';
import TemplateManagerDialog from '@/components/agency/TemplateManagerDialog';
import TemplateUploadDialog from '@/components/agency/TemplateUploadDialog';
import { useAgency } from '@/context/AgencyContext';
import {
  templateAudienceLabel,
  templateEngineLabel,
  templateSourceLabel,
  templateStatusClass,
  templateStatusLabel,
  templateVersionNumber,
} from '@/lib/templates';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';
import type {
  AgencyAsset,
  AgencyPdfSlotMap,
  AgencyPdfTokenOption,
  AgencyTemplate,
  AgencyTemplateAudience,
  AgencyTemplateListStatus,
} from '@/types';
import { toast } from 'sonner';

const errorMessage = (error: unknown, fallback: string): string =>
  error instanceof Error && error.message ? error.message : fallback;

const TEMPLATE_PAGE_SIZE = 9;

const statusFilterLabel: Record<AgencyTemplateListStatus, string> = {
  all: 'All statuses',
  active: 'Active',
  draft: 'Drafts',
  archived: 'Archived',
};

/**
 * A6d: the tenant template gallery. Every member can see active client
 * templates; owners and admins manage uploads, versions, defaults and archive.
 * Template sources and asset snapshots remain private on the server.
 */
const AgencyTemplates: React.FC = () => {
  const { activeAgency, activeAgencyId, canManage, refreshAgencies } = useAgency();
  const [searchParams, setSearchParams] = useSearchParams();

  const [templates, setTemplates] = useState<AgencyTemplate[]>([]);
  const [assets, setAssets] = useState<AgencyAsset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] =
    useState<AgencyTemplateListStatus>('all');
  const [audienceFilter, setAudienceFilter] = useState<
    'all' | AgencyTemplateAudience
  >('all');
  const [manageId, setManageId] = useState<string | null>(null);
  const [templatePage, setTemplatePage] = useState(1);
  const [uploadChoiceOpen, setUploadChoiceOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [pdfUploadOpen, setPdfUploadOpen] = useState(false);
  const [pdfDraft, setPdfDraft] = useState<PdfTemplateDraft | null>(null);
  const [pdfTokens, setPdfTokens] = useState<AgencyPdfTokenOption[]>([]);
  const [pdfSaving, setPdfSaving] = useState(false);
  const [defaultingId, setDefaultingId] = useState<string | null>(null);
  const requestRef = useRef(0);

  const loadTemplates = useCallback(
    async (showSpinner = true) => {
      if (!activeAgencyId) return;
      const requestId = ++requestRef.current;
      if (showSpinner) setLoading(true);
      setError(null);
      try {
        const result = await api.getAgencyTemplates(
          activeAgencyId,
          canManage ? { status: 'all' } : undefined
        );
        if (requestId === requestRef.current) {
          setTemplates(result.templates ?? []);
        }
      } catch (err) {
        if (requestId === requestRef.current) {
          setTemplates([]);
          setError(
            errorMessage(err, 'We could not load the template gallery.')
          );
        }
      } finally {
        if (showSpinner && requestId === requestRef.current) {
          setLoading(false);
        }
      }
    },
    [activeAgencyId, canManage]
  );

  useEffect(() => {
    setTemplates([]);
    setManageId(null);
    setUploadOpen(false);
    if (!activeAgencyId) {
      setLoading(false);
      return;
    }
    void loadTemplates(true);
  }, [activeAgencyId, loadTemplates]);

  useEffect(() => {
    return () => {
      requestRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!activeAgencyId || !canManage) {
      setAssets([]);
      setAssetsLoading(false);
      return;
    }
    let cancelled = false;
    setAssetsLoading(true);
    api
      .getAgencyAssets(activeAgencyId)
      .then((result) => {
        if (!cancelled) setAssets(result.assets ?? []);
      })
      .catch((err) => {
        if (cancelled) return;
        setAssets([]);
        toast.error(
          errorMessage(err, 'We could not load the brand asset library.')
        );
      })
      .finally(() => {
        if (!cancelled) setAssetsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeAgencyId, canManage]);

  const updateTemplate = useCallback((updated: AgencyTemplate) => {
    setTemplates((prev) =>
      prev.map((template) =>
        template._id === updated._id ? updated : template
      )
    );
  }, []);

  const refreshTemplates = useCallback(async () => {
    await loadTemplates(false);
  }, [loadTemplates]);

  const visibleTemplates = useMemo(() => {
    if (!canManage) return templates;
    return templates.filter((template) => {
      if (statusFilter !== 'all' && template.status !== statusFilter) {
        return false;
      }
      if (
        audienceFilter !== 'all' &&
        template.audience !== audienceFilter
      ) {
        return false;
      }
      return true;
    });
  }, [templates, canManage, statusFilter, audienceFilter]);

  const templateTotalPages = Math.max(
    1,
    Math.ceil(visibleTemplates.length / TEMPLATE_PAGE_SIZE)
  );
  const pagedTemplates = visibleTemplates.slice(
    (templatePage - 1) * TEMPLATE_PAGE_SIZE,
    templatePage * TEMPLATE_PAGE_SIZE
  );

  useEffect(() => {
    setTemplatePage(1);
  }, [statusFilter, audienceFilter]);

  useEffect(() => {
    if (templatePage > templateTotalPages) {
      setTemplatePage(templateTotalPages);
    }
  }, [templatePage, templateTotalPages]);

  const managingTemplate =
    templates.find((template) => template._id === manageId) ?? null;
  const brochure = templates.find((template) => template.builtinKey === 'brochure');
  const editDesign = searchParams.get('editDesign');
  const designTemplate = canManage && templates.find(
    (template) => template._id === editDesign && template.engine === 'pdf-background'
  );
  const editVersion = Number(searchParams.get('version'));
  const editPage = Number(searchParams.get('page'));
  const editSlot = searchParams.get('slot');
  const closeDesign = () => {
    const next = new URLSearchParams(searchParams);
    ['editDesign', 'version', 'page', 'slot'].forEach((key) => next.delete(key));
    setSearchParams(next, { replace: true });
  };

  const startPdfUpload = async (draft: PdfTemplateDraft) => {
    if (!activeAgencyId) return;
    const catalog = await api.getAgencyPdfTokenCatalog(
      activeAgencyId,
      draft.audience
    );
    setPdfTokens(catalog.tokens ?? []);
    setPdfDraft(draft);
    setPdfUploadOpen(false);
  };

  const savePdfTemplate = async (slotMap: AgencyPdfSlotMap) => {
    if (!activeAgencyId || !pdfDraft) return;
    setPdfSaving(true);
    try {
      const result = await api.createAgencyPdfTemplate(activeAgencyId, {
        file: pdfDraft.file,
        name: pdfDraft.name,
        description: pdfDraft.description,
        audience: pdfDraft.audience,
        slotMap,
        assets: pdfDraft.assets,
      });
      toast.success(
        result.message || 'Template uploaded as a draft. Preview it next.'
      );
      setPdfDraft(null);
      await loadTemplates(false);
      setManageId(result.template._id);
    } catch (error) {
      toast.error(
        errorMessage(error, 'We could not save that PDF template.')
      );
    } finally {
      setPdfSaving(false);
    }
  };

  const makeDefault = async (template: AgencyTemplate) => {
    if (!activeAgencyId) return;
    setDefaultingId(template._id);
    try {
      await api.setDefaultAgencyTemplate(activeAgencyId, template._id);
      await refreshTemplates();
      toast.success('Default updated for this audience.');
    } catch (err) {
      toast.error(
        errorMessage(err, 'We could not make this the default template.')
      );
    } finally {
      setDefaultingId(null);
    }
  };

  const chooseUpload = (kind: 'html' | 'pdf') => {
    setUploadChoiceOpen(false);
    if (kind === 'html') setUploadOpen(true);
    else setPdfUploadOpen(true);
  };

  if (!activeAgencyId) {
    return (
      <Card className="rounded-2xl border-agency-line bg-agency-panel shadow-none">
        <CardContent className="p-10 text-center text-sm text-agency-muted">
          Create or join an agency to manage proposal templates.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <AgencyPageHeader
        title="Templates"
        meta={
          <Badge variant="outline" className="text-xs">
            {visibleTemplates.length}{' '}
            {visibleTemplates.length === 1 ? 'template' : 'templates'}
          </Badge>
        }
        description="Branded proposal layouts for every trip. Exports pin the template version and quote they used, so later changes never rewrite an existing document."
        actions={
          !canManage ? (
            <Badge
              variant="outline"
              className="gap-1 text-xs text-agency-muted"
            >
              <Lock className="h-3 w-3" />
              Read-only
            </Badge>
          ) : undefined
        }
      />

      {canManage && activeAgency && brochure && (
        <BuiltinProposalSetup
          key={activeAgency._id}
          agency={activeAgency}
          template={brochure}
          assets={assets}
          onSaved={async () => {
            await Promise.all([refreshTemplates(), refreshAgencies()]);
          }}
        />
      )}

      <details open={!canManage || Boolean(editDesign)}>
        <summary className="cursor-pointer rounded-xl border border-agency-line p-4 font-semibold">
          {canManage ? 'Advanced templates' : 'Available templates'}
        </summary>
        <div className="mt-4 space-y-4">
          {canManage && (
            <Button onClick={() => setUploadChoiceOpen(true)}>
              <Upload className="mr-1.5 h-4 w-4" />
              Upload template
            </Button>
          )}
      {canManage ? (
        <div className="flex flex-wrap items-center gap-2">
          <AgencySegmented
            ariaLabel="Template status"
            value={statusFilter}
            onChange={(value) =>
              setStatusFilter(value as AgencyTemplateListStatus)
            }
            options={(
              Object.keys(statusFilterLabel) as AgencyTemplateListStatus[]
            ).map((status) => ({
              value: status,
              label: statusFilterLabel[status],
            }))}
          />
          <AgencySegmented
            ariaLabel="Template audience"
            value={audienceFilter}
            onChange={(value) =>
              setAudienceFilter(value as 'all' | AgencyTemplateAudience)
            }
            options={
              [
                { value: 'all', label: 'All audiences' },
                { value: 'client', label: 'Clients' },
                { value: 'internal', label: 'Internal' },
              ] as Array<{ value: 'all' | AgencyTemplateAudience; label: string }>
            }
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void loadTemplates(true)}
            title="Reload templates"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-xl border border-agency-line bg-agency-soft/60 px-3 py-2.5 text-xs text-agency-muted">
          <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            You can use active client templates in proposal exports. Uploading,
            previewing, activating and archiving templates is limited to owners
            and admins.
          </span>
        </div>
      )}

      {loading ? (
        <Card className="rounded-2xl border-agency-line bg-agency-panel shadow-none">
          <CardContent className="flex items-center justify-center gap-2 py-20 text-sm text-agency-muted">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading templates...
          </CardContent>
        </Card>
      ) : error ? (
        <Card
          role="alert"
          className="rounded-2xl border-destructive/30 bg-agency-panel shadow-none dark:border-destructive/20"
        >
          <CardContent className="space-y-3 py-14 text-center">
            <AlertTriangle className="mx-auto h-6 w-6 text-destructive-ink" />
            <p className="text-sm text-destructive-ink">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void loadTemplates(true)}
            >
              <RefreshCw className="mr-2 h-3.5 w-3.5" />
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : visibleTemplates.length === 0 ? (
        <Card className="rounded-2xl border-dashed border-agency-line bg-agency-panel shadow-none">
          <CardContent className="space-y-3 py-16 text-center">
            <LayoutTemplate className="mx-auto h-7 w-7 text-agency-muted/40" />
            <p className="text-sm font-medium text-agency-ink">
              {templates.length === 0
                ? 'No templates yet'
                : 'No templates match these filters'}
            </p>
            <p className="mx-auto max-w-md text-xs leading-5 text-agency-muted">
              {templates.length === 0
                ? canManage
                  ? 'Upload a self-contained HTML template, or keep your own PDF design and map waytowalk data onto it.'
                  : 'Built-in and custom templates will appear here once an admin makes them active.'
                : 'Try another status or audience filter.'}
            </p>
            {canManage && templates.length === 0 ? (
              <Button
                size="sm"
                onClick={() => setUploadChoiceOpen(true)}
              >
                <Upload className="mr-1.5 h-3.5 w-3.5" />
                Upload template
              </Button>
            ) : null}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pagedTemplates.map((template) => {
            const version = templateVersionNumber(template);
            const internal = template.audience === 'internal';
            return (
              <Card
                key={template._id}
                className="flex rounded-2xl border-agency-line bg-agency-panel shadow-none"
              >
                <CardContent className="flex flex-1 flex-col p-4">
                  <div className="flex items-start gap-3">
                    <span
                      className={cn(
                        'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                        internal
                          ? 'bg-admin-accent/10 text-admin-accent-ink dark:bg-admin-accent/60'
                          : 'bg-agency-accent-soft text-agency-accent-ink'
                      )}
                    >
                      {internal ? (
                        <ShieldAlert className="h-5 w-5" />
                      ) : (
                        <FileText className="h-5 w-5" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h2 className="text-sm font-semibold text-agency-ink">
                          {template.name}
                        </h2>
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-xs',
                            templateStatusClass(template.status)
                          )}
                        >
                          {templateStatusLabel(template.status)}
                        </Badge>
                        {template.isDefault ? (
                          <Badge
                            variant="outline"
                            className="border-warning/30 bg-warning/10 text-xs text-warning-ink dark:border-warning/40 dark:bg-warning/20"
                          >
                            <Star className="mr-1 h-2.5 w-2.5" />
                            Default
                          </Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-agency-muted">
                        {template.description ||
                          (internal
                            ? 'Desk copy with internal estimates.'
                            : 'Client-facing proposal document.')}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="text-xs">
                      {templateAudienceLabel(template.audience)}
                    </Badge>
                    <Badge variant="outline" className="text-xs">
                      {templateSourceLabel(template)}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-xs',
                        template.engine === 'pdf-background'
                          ? 'border-accent/30 bg-accent/10 text-accent-ink dark:border-accent/40 dark:bg-accent/40'
                          : undefined
                      )}
                    >
                      {templateEngineLabel(template)}
                    </Badge>
                    <Badge variant="outline" className="text-xs">
                      v{version}
                    </Badge>
                    {template.status === 'active' && template.activeVersion ? (
                      <span className="text-xs text-agency-muted">
                        active version
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-3">
                    {canManage && !template.builtinKey ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setManageId(template._id)}
                      >
                        Manage
                      </Button>
                    ) : null}
                    {canManage &&
                    template.status === 'active' &&
                    !template.isDefault ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void makeDefault(template)}
                        disabled={defaultingId === template._id}
                      >
                        {defaultingId === template._id ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Star className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Set default
                      </Button>
                    ) : null}
                    {canManage && template.builtinKey ? (
                      <span className="text-xs text-agency-muted">
                        Managed by waytowalk
                      </span>
                    ) : null}
                    {!canManage ? (
                      <span className="flex items-center gap-1 text-xs text-agency-muted">
                        <Lock className="h-3 w-3" />
                        Read-only
                      </span>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}

          <AdminPagination
            page={templatePage}
            totalPages={templateTotalPages}
            total={visibleTemplates.length}
            noun="template"
            onChange={setTemplatePage}
            className="rounded-xl border border-agency-line md:col-span-2 xl:col-span-3"
          />
        </div>
      )}

        </div>
      </details>

      {designTemplate && Number.isSafeInteger(editVersion) && editVersion > 0 && (
        <PdfTemplateLayoutEditorDialog
          key={`${designTemplate._id}:${editVersion}:${editSlot ?? ''}`}
          open
          onOpenChange={(open) => { if (!open) closeDesign(); }}
          agencyId={activeAgencyId}
          template={designTemplate}
          version={{ version: editVersion }}
          initialSelection={editPage > 0 && editSlot ? { page: editPage, slotId: editSlot } : undefined}
          onSaved={async () => {
            await refreshTemplates();
            closeDesign();
            setManageId(designTemplate._id);
          }}
        />
      )}
      {canManage ? (
        <>
          <Dialog open={uploadChoiceOpen} onOpenChange={setUploadChoiceOpen}>
            <DialogContent className="rounded-2xl sm:rounded-2xl sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Upload a template</DialogTitle>
                <DialogDescription>
                  Bring your own design and map waytowalk data onto it. Both
                  kinds export as proposal documents.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => chooseUpload('html')}
                  className="flex w-full items-center gap-3 rounded-xl border border-agency-line bg-agency-soft/60 p-4 text-left transition hover:border-agency-accent hover:bg-agency-soft"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
                    <Code2 className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-agency-ink">
                      HTML template
                    </span>
                    <span className="block text-xs text-agency-muted">
                      A self-contained styled page. Edit the source in-app at
                      any time.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => chooseUpload('pdf')}
                  className="flex w-full items-center gap-3 rounded-xl border border-agency-line bg-agency-panel p-4 text-left transition hover:border-agency-accent hover:bg-agency-soft/60"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-ink dark:bg-accent/60">
                    <FileType2 className="h-5 w-5" />
                  </span>
                  <span>
                    <span className="block text-sm font-semibold text-agency-ink">
                      PDF design
                    </span>
                    <span className="block text-xs text-agency-muted">
                      Keep the agency's own PDF and map data slots onto it
                      visually.
                    </span>
                  </span>
                </button>
              </div>
            </DialogContent>
          </Dialog>
          <TemplateUploadDialog
            open={uploadOpen}
            onOpenChange={setUploadOpen}
            agencyId={activeAgencyId}
            assets={assets}
            assetsLoading={assetsLoading}
            onSaved={async (result) => {
              setUploadOpen(false);
              await loadTemplates(false);
              setManageId(result.template._id);
            }}
          />
          <PdfTemplateUploadDialog
            open={pdfUploadOpen}
            onOpenChange={setPdfUploadOpen}
            assets={assets}
            assetsLoading={assetsLoading}
            onContinue={startPdfUpload}
          />
          {pdfDraft ? (
            <PdfLayoutMapperDialog
              open
              onOpenChange={(next) => {
                if (!next && !pdfSaving) setPdfDraft(null);
              }}
              pdfSource={pdfDraft.file}
              audience={pdfDraft.audience}
              tokens={pdfTokens}
              saving={pdfSaving}
              saveLabel="Save template"
              title={`Map data slots · ${pdfDraft.name}`}
              description="Add text and image boxes over the agency design, bind each one to a waytowalk field, and mark the page that should repeat for each itinerary day."
              onSave={savePdfTemplate}
            />
          ) : null}
          {managingTemplate ? (
            <TemplateManagerDialog
              open
              onOpenChange={(next) => {
                if (!next) setManageId(null);
              }}
              agencyId={activeAgencyId}
              template={managingTemplate}
              assets={assets}
              assetsLoading={assetsLoading}
              onTemplateChanged={updateTemplate}
              onRefreshTemplates={refreshTemplates}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
};

export default AgencyTemplates;
