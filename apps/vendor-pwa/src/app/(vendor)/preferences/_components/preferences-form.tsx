'use client';

import * as React from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { createBrowserClient } from '@errand/api-client/browser';
import { MonitorIcon, MoonIcon, SunIcon, UploadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/ahia/surface';
import { toast } from '@/components/ahia/toast';
import { useVendorShell } from '@/components/ahia/vendor-provider';
import { ACCENTS, ACCENT_META, type Accent, type ThemePreference } from '@/lib/preferences';
import { setThemePreference } from '@/lib/shell-actions';
import { cn } from '@/lib/utils';
import { updateBranding } from '@/app/(vendor)/preferences/_lib/actions';

const CONTROL = 'h-11 rounded-control bg-surface px-3.5 text-base md:h-10 md:text-sm';

function applyAccent(accent: Accent) {
  document.documentElement.dataset.accent = accent;
  document.documentElement.style.setProperty('--accent-h', String(ACCENT_META[accent].hue));
}

export function ThemeCard({ initialTheme }: { initialTheme: ThemePreference }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const current = mounted ? (theme ?? initialTheme) : initialTheme;

  const opts: { v: ThemePreference; label: string; icon: typeof SunIcon }[] = [
    { v: 'light', label: 'Light', icon: SunIcon },
    { v: 'dark', label: 'Dark', icon: MoonIcon },
    { v: 'system', label: 'System', icon: MonitorIcon },
  ];

  const pick = async (v: ThemePreference) => {
    setTheme(v);
    const res = await setThemePreference({ theme: v });
    if (!res.ok) toast.error('Could not save your theme', { description: res.error });
  };

  return (
    <Card as="section" className="flex flex-col gap-4">
      <CardHeader>
        <div>
          <CardTitle>Theme</CardTitle>
          <CardMeta>Never locked — pick what&apos;s easiest on your eyes</CardMeta>
        </div>
      </CardHeader>
      <div className="grid grid-cols-3 gap-2">
        {opts.map(({ v, label, icon: Icon }) => (
          <button
            key={v}
            type="button"
            onClick={() => void pick(v)}
            aria-pressed={current === v}
            className={cn(
              'rounded-control flex flex-col items-center gap-1.5 border py-3 text-[13px] font-medium transition-colors',
              current === v
                ? 'border-accent bg-accent-soft text-text'
                : 'border-hairline text-text-muted hover:bg-surface-2',
            )}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>
    </Card>
  );
}

export function BrandingCard({
  vendorId,
  initialAccent,
  initialLogoUrl,
  initialLogoPath,
  initialDisplayName,
  initialCompactTables,
}: {
  vendorId: string;
  initialAccent: Accent;
  initialLogoUrl: string | null;
  initialLogoPath: string | null;
  initialDisplayName: string;
  initialCompactTables: boolean;
}) {
  const router = useRouter();
  const shell = useVendorShell();
  const [accent, setAccent] = React.useState<Accent>(initialAccent);
  const [logoUrl, setLogoUrl] = React.useState(initialLogoUrl);
  const [logoPath, setLogoPath] = React.useState(initialLogoPath);
  const [displayName, setDisplayName] = React.useState(initialDisplayName);
  const [compactTables, setCompactTables] = React.useState(initialCompactTables);
  const [uploading, setUploading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const pickAccent = async (a: Accent) => {
    setAccent(a);
    applyAccent(a);
    const res = await updateBranding({ accent: a });
    if (!res.ok) toast.error('Could not save your accent', { description: res.error });
  };

  const onLogo = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) {
      toast.error('That image is too big', { description: 'Up to 5 MB.' });
      return;
    }
    setUploading(true);
    try {
      const sb = createBrowserClient();
      const ext = file.name.split('.').pop() ?? 'png';
      const path = `${vendorId}/logo-${Date.now()}.${ext}`;
      const { error } = await sb.storage
        .from('vendor-media')
        .upload(path, file, { upsert: true, contentType: file.type || undefined });
      if (error) throw error;
      const { data } = sb.storage.from('vendor-media').getPublicUrl(path);
      const res = await updateBranding({ logoPath: path });
      if (!res.ok) {
        toast.error('Logo uploaded but could not be saved', { description: res.error });
      } else {
        setLogoPath(path);
        setLogoUrl(data.publicUrl);
        toast.success('Logo updated');
        router.refresh();
      }
    } catch (e) {
      toast.error('Could not upload that logo', {
        description: e instanceof Error ? e.message : 'Try again.',
      });
    } finally {
      setUploading(false);
    }
  };

  const onSave = async () => {
    setSaving(true);
    const res = await updateBranding({
      shopDisplayName: displayName.trim() || null,
      compactTables,
    });
    setSaving(false);
    if (!res.ok) {
      toast.error('Could not save', { description: res.error });
      return;
    }
    toast.success('Preferences saved');
    router.refresh();
  };

  return (
    <Card as="section" className="flex flex-col gap-5">
      <CardHeader>
        <div>
          <CardTitle>Branding</CardTitle>
          <CardMeta>How your stall looks across Errand</CardMeta>
        </div>
      </CardHeader>

      <Field>
        <FieldLabel className="text-[13.5px] font-medium">Accent</FieldLabel>
        <div
          role="radiogroup"
          aria-label="Accent"
          className="rounded-pill bg-surface-2 flex w-fit items-center gap-1 p-1"
        >
          {ACCENTS.map((a) => (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={accent === a}
              title={`${ACCENT_META[a].label} — ${ACCENT_META[a].note}`}
              onClick={() => void pickAccent(a)}
              className={cn(
                'rounded-pill grid size-9 place-items-center transition-transform',
                accent === a && 'ring-accent ring-offset-surface-2 scale-105 ring-2 ring-offset-2',
              )}
            >
              <span
                className="rounded-pill size-6"
                style={{ background: `oklch(0.55 0.13 ${ACCENT_META[a].hue})` }}
              />
              <span className="sr-only">{ACCENT_META[a].label}</span>
            </button>
          ))}
        </div>
        <FieldDescription className="text-[12.5px]">
          Applies everywhere, right away
        </FieldDescription>
      </Field>

      <Field>
        <FieldLabel className="text-[13.5px] font-medium">Logo</FieldLabel>
        <div className="flex items-center gap-3">
          <span className="rounded-control bg-surface-2 grid size-14 shrink-0 place-items-center overflow-hidden">
            {logoUrl ? (
              <Image
                src={logoUrl}
                alt=""
                width={56}
                height={56}
                className="size-14 object-cover"
                unoptimized
              />
            ) : (
              <span className="text-text-faint text-[11px]">No logo</span>
            )}
          </span>
          <Button type="button" variant="outline" size="sm" asChild disabled={uploading}>
            <label htmlFor="logo-file" className="cursor-pointer">
              <UploadIcon className="size-3.5" />
              {uploading ? 'Uploading…' : logoPath ? 'Replace logo' : 'Upload logo'}
            </label>
          </Button>
          <input
            id="logo-file"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void onLogo(file);
            }}
          />
        </div>
      </Field>

      <Field>
        <FieldLabel htmlFor="pref-display-name" className="text-[13.5px] font-medium">
          Shop display name
        </FieldLabel>
        <Input
          id="pref-display-name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder={shell.vendor.name}
          className={CONTROL}
        />
        <FieldDescription className="text-[12.5px]">
          Shown instead of your registered name — leave it as your stall name if unsure
        </FieldDescription>
      </Field>

      <div className="flex items-center justify-between gap-3 pt-1">
        <label className="rounded-control bg-surface-2 flex flex-1 items-center justify-between gap-4 px-4 py-3">
          <span className="min-w-0">
            <span className="block text-[14px] font-medium">Compact tables</span>
            <span className="text-text-muted block text-[12.5px]">
              Tighter rows on Orders, Menu and Wallet
            </span>
          </span>
          <input
            type="checkbox"
            checked={compactTables}
            onChange={(e) => setCompactTables(e.target.checked)}
            className="accent-accent size-5"
            aria-label="Compact tables"
          />
        </label>
      </div>

      <div className="flex justify-end">
        <Button type="button" onClick={onSave} disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
    </Card>
  );
}
