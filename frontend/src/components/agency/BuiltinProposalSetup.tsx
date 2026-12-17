import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/services/api';
import type { Agency, AgencyAsset, AgencyTemplate } from '@/types';
import { toast } from 'sonner';

const sections = [
  { field: 'proposalShowOverview', label: 'Trip overview' },
  { field: 'proposalShowPricing', label: 'Pricing page and cover total' },
  { field: 'proposalShowPractical', label: 'Practical information' },
] as const;
const imageFields = [
  { field: 'logoUrl', label: 'Agency logo' },
  { field: 'proposalCoverUrl', label: 'Cover image' },
] as const;

interface Props {
  agency: Agency;
  template: AgencyTemplate;
  assets: AgencyAsset[];
  onSaved: () => Promise<void>;
}

export function BuiltinProposalSetup({ agency, template, assets, onSaved }: Props) {
  const [design, setDesign] = useState(() => ({
    logoUrl: agency.branding.logoUrl ?? '',
    proposalCoverUrl: agency.branding.proposalCoverUrl ?? '',
    primaryColor: agency.branding.primaryColor || '#0F766E',
    accentColor: agency.branding.accentColor || '#F59E0B',
    proposalShowOverview: agency.branding.proposalShowOverview !== false,
    proposalShowPricing: agency.branding.proposalShowPricing !== false,
    proposalShowPractical: agency.branding.proposalShowPractical !== false,
  }));
  const [uploads, setUploads] = useState<AgencyAsset[]>([]);
  const [preview, setPreview] = useState<{ html: string; pageCount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const images = [...uploads, ...assets.filter((asset) => !uploads.some((upload) => upload._id === asset._id))]
    .filter((asset) => asset.mime.startsWith('image/'));

  function change<K extends keyof typeof design>(field: K, value: typeof design[K]) {
    setDesign((current) => ({ ...current, [field]: value }));
    setPreview(null);
  }

  const upload = async (field: 'logoUrl' | 'proposalCoverUrl', file: File) => {
    setBusy(true);
    setError('');
    try {
      const { asset } = await api.uploadAgencyAsset(agency._id, file, { kind: 'image' });
      setUploads((current) => [asset, ...current]);
      change(field, asset.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload the image.');
    } finally {
      setBusy(false);
    }
  };

  const showSample = async () => {
    setBusy(true);
    setError('');
    try {
      setPreview(await api.previewBuiltinProposalDesign(agency._id, design));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not preview the sample proposal.');
    } finally {
      setBusy(false);
    }
  };

  const saveDefault = async () => {
    setBusy(true);
    setError('');
    let brandingSaved = false;
    try {
      await api.updateAgency(agency._id, { branding: design });
      brandingSaved = true;
      if (!template.isDefault) await api.setDefaultAgencyTemplate(agency._id, template._id);
      await onSaved();
      toast.success('Default client proposal updated.');
    } catch (err) {
      setError(brandingSaved
        ? 'Branding saved. Try setting the default again.'
        : err instanceof Error ? err.message : 'Could not save the proposal design.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader><CardTitle className="text-xl">Default client proposal</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <fieldset disabled={busy} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {imageFields.map(({ field, label }) => (
              <div className="space-y-2" key={field}>
                <Label htmlFor={field}>{label}</Label>
                <select
                  id={field}
                  className="min-h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={design[field]}
                  onChange={(event) => change(field, event.target.value)}
                >
                  <option value="">None</option>
                  {design[field] && !images.some((asset) => asset.url === design[field]) && (
                    <option value={design[field]}>Current image</option>
                  )}
                  {images.map((asset) => <option key={asset._id} value={asset.url}>{asset.originalName || 'Brand image'}</option>)}
                </select>
                <Input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  aria-label={`Upload ${label.toLowerCase()}`}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (file) void upload(field, file);
                  }}
                />
              </div>
            ))}
            <div className="space-y-2">
              <Label htmlFor="proposal-primary-color">Primary color</Label>
              <Input id="proposal-primary-color" type="color" value={design.primaryColor} onChange={(event) => change('primaryColor', event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="proposal-accent-color">Accent color</Label>
              <Input id="proposal-accent-color" type="color" value={design.accentColor} onChange={(event) => change('accentColor', event.target.value)} />
            </div>
          </div>
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-2 text-sm font-medium">Include in PDF</legend>
            {sections.map(({ field, label }) => (
              <label key={field} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={design[field]} onChange={(event) => change(field, event.target.checked)} />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => void showSample()}>Preview sample proposal</Button>
            <Button type="button" onClick={() => void saveDefault()}>{template.isDefault ? 'Save default design' : 'Save and set as default'}</Button>
          </div>
        </fieldset>
        {busy && <p role="status" className="text-sm text-muted-foreground">Working…</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {preview && (
          <iframe title="Sample client proposal" sandbox="" srcDoc={preview.html} className="h-[560px] w-full rounded-lg border bg-white" />
        )}
      </CardContent>
    </Card>
  );
}
