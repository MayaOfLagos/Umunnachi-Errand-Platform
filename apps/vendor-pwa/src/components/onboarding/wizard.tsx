'use client';

/**
 * The Know-Your-Vendor wizard: one step per active `kyc_requirements` row (whatever
 * the admin has configured, in `sort_order`), then a review step, then submit.
 * Renders whenever the vendor is allowed to edit (`not_started`, `in_progress`,
 * `changes_requested`, `rejected` — `vendor_save_kyc_answer` refuses the rest).
 */
import * as React from 'react';
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CircleAlertIcon,
  PencilIcon,
} from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardMeta } from '@/components/ahia/surface';
import { toast } from '@/components/ahia/toast';
import { cn } from '@/lib/utils';
import { saveKycAnswer, submitKyc } from '@/app/(vendor)/onboarding/_lib/actions';
import { KycField, type KycFieldValue } from '@/components/onboarding/kyc-field';
import { openKycFileInTab } from '@/components/onboarding/kyc-file-preview';
import {
  fileNameFromPath,
  isKycFieldType,
  parseKycFileMeta,
  parseKycOptions,
  type KycProgressRow,
} from '@/components/onboarding/types';

interface WizardProps {
  vendorId: string;
  rows: KycProgressRow[];
  banner?: React.ReactNode;
  /** Land on the review step (changes requested / rejected already have every answer). */
  startAtReview?: boolean;
  /**
   * `kyc.review_turnaround_text` (W6). Null when ops have cleared it, and the
   * submit toast then says nothing about how long a review takes rather than
   * repeating a day this file picked.
   */
  turnaround?: string | null;
}

function toAnswerValue(row: KycProgressRow): KycFieldValue {
  const type = isKycFieldType(row.type) ? row.type : 'text';
  if (type === 'file') {
    return {
      value: null,
      filePath: row.file_path ?? null,
      fileMeta: parseKycFileMeta(row.value) ?? {
        name: fileNameFromPath(row.file_path) ?? 'Uploaded file',
      },
    };
  }
  const raw = row.value;
  // `vendor_kyc_progress.is_answered` treats a saved `false` as answered — only a
  // genuinely missing row (SQL null via the left join) means "not answered yet".
  if (type === 'checkbox') {
    return {
      value: raw === true ? true : raw === false ? false : null,
      filePath: null,
      fileMeta: null,
    };
  }
  if (type === 'number')
    return { value: typeof raw === 'number' ? raw : null, filePath: null, fileMeta: null };
  return {
    value: typeof raw === 'string' ? raw : raw == null ? null : String(raw),
    filePath: null,
    fileMeta: null,
  };
}

/** Human-readable value for the review list — a `select` shows its option label, not the raw value. */
function reviewValue(row: KycProgressRow, a: KycFieldValue): string {
  if (a.filePath) return a.fileMeta?.name ?? 'File uploaded';
  if (a.value === true) return 'Yes';
  if (a.value === false || a.value == null || a.value === '') return 'Not answered yet';
  if (row.type === 'select') {
    const match = parseKycOptions(row.options).find((o) => o.value === String(a.value));
    if (match) return match.label;
  }
  return String(a.value);
}

/** What `saveKycAnswer` stores for a step: the value and the file path, nothing else. */
interface SavedAnswer {
  value: unknown;
  filePath: string | null;
}

/** Key order does not change what a JSON value means; sort it before comparing. */
function canonical(v: unknown): string {
  return JSON.stringify(v ?? null, (_key, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(
          Object.entries(x as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)),
        )
      : x,
  );
}

function sameAnswer(a: SavedAnswer, b: SavedAnswer): boolean {
  return (a.filePath ?? null) === (b.filePath ?? null) && canonical(a.value) === canonical(b.value);
}

function isAnswered(v: KycFieldValue): boolean {
  if (v.filePath) return true;
  if (v.value === null || v.value === undefined) return false;
  if (v.value === '') return false;
  return true;
}

export function KycWizard({
  vendorId,
  rows,
  banner,
  startAtReview,
  turnaround = null,
}: WizardProps) {
  const steps = React.useMemo(() => rows.filter((r) => isKycFieldType(r.type) && r.key), [rows]);
  const [answers, setAnswers] = React.useState<Record<string, KycFieldValue>>(() =>
    Object.fromEntries(steps.map((r) => [r.key as string, toAnswerValue(r)])),
  );
  const [errors, setErrors] = React.useState<Record<string, string | null>>({});
  const [saving, setSaving] = React.useState<Record<string, boolean>>({});
  const [uploading, setUploading] = React.useState<Record<string, boolean>>({});
  const [stepIndex, setStepIndex] = React.useState(startAtReview ? steps.length : 0);
  const [submitting, setSubmitting] = React.useState(false);
  // The last value the server holds for each step: what the page loaded, then
  // whatever a save succeeded with. Leaving a step saves only when the answer
  // differs from this, because every `saveKycAnswer` rewrites the row's
  // `updated_at` and adds a `kyc.answer_saved` audit row, and a vendor tapping
  // through her steps to check them has changed nothing.
  const savedRef = React.useRef<Record<string, SavedAnswer>>(
    Object.fromEntries(
      steps.map((r) => {
        const a = toAnswerValue(r);
        return [r.key as string, { value: a.value, filePath: a.filePath }];
      }),
    ),
  );

  const requiredKeys = React.useMemo(
    () => steps.filter((r) => r.required).map((r) => r.key as string),
    [steps],
  );
  const missing = requiredKeys.filter(
    (k) => !isAnswered(answers[k] ?? { value: null, filePath: null, fileMeta: null }),
  );
  const answeredCount = steps.filter((r) =>
    isAnswered(answers[r.key as string] ?? { value: null, filePath: null, fileMeta: null }),
  ).length;
  const canSubmit = missing.length === 0;
  const isReview = stepIndex >= steps.length;
  const current = steps[stepIndex];

  const persist = React.useCallback(
    async (key: string, patch: Partial<KycFieldValue>) => {
      setSaving((s) => ({ ...s, [key]: true }));
      setErrors((e) => ({ ...e, [key]: null }));
      const next = { ...answers[key], ...patch };
      const sent: SavedAnswer = {
        value: patch.value !== undefined ? patch.value : next.value,
        filePath: (patch.filePath !== undefined ? patch.filePath : next.filePath) ?? null,
      };
      // Recorded before the call, not after: Next.js runs server actions one at a
      // time, so behind the file previews' signed-URL actions this save can wait
      // several seconds, and a step change in that window would otherwise send
      // the same value again. A failed save puts the previous snapshot back, so
      // the next step change retries.
      const previous = savedRef.current[key];
      savedRef.current[key] = sent;
      const res = await saveKycAnswer({
        key,
        value: sent.value as never,
        filePath: sent.filePath,
      });
      setSaving((s) => ({ ...s, [key]: false }));
      if (!res.ok) {
        if (savedRef.current[key] === sent) {
          if (previous) savedRef.current[key] = previous;
          else delete savedRef.current[key];
        }
        setErrors((e) => ({ ...e, [key]: res.error }));
        toast.error('Could not save that answer', { description: res.error });
        return false;
      }
      return true;
    },
    [answers],
  );

  const onChange = (key: string, value: string | number | boolean | null) => {
    setAnswers((a) => ({
      ...a,
      [key]: {
        ...a[key],
        value,
        filePath: a[key]?.filePath ?? null,
        fileMeta: a[key]?.fileMeta ?? null,
      },
    }));
  };

  const onBlurSave = (key: string) => {
    const v = answers[key];
    if (!v) return;
    // Unchanged since the last save (sent or in flight): nothing to write. A
    // failed save restores the snapshot it replaced, so the next step change
    // tries again.
    const saved = savedRef.current[key];
    if (saved && sameAnswer(saved, { value: v.value, filePath: v.filePath ?? null })) return;
    // A required checkbox cannot be saved as `false` — the RPC rejects it; clearing
    // it locally (leave unanswered) is the correct "unaccepted" state instead.
    void persist(key, { value: v.value, filePath: v.filePath });
  };

  const onFile = async (key: string, requirementId: string, file: File) => {
    setUploading((u) => ({ ...u, [key]: true }));
    try {
      const sb = createBrowserClient();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120);
      const path = `${vendorId}/${key}/${Date.now()}-${safeName}`;
      const { error } = await sb.storage
        .from('vendor-kyc')
        .upload(path, file, { upsert: true, contentType: file.type || undefined });
      if (error) throw error;
      const meta = { name: file.name, size: file.size, mime: file.type || undefined };
      setAnswers((a) => ({
        ...a,
        [key]: { value: meta as never, filePath: path, fileMeta: meta },
      }));
      // As in `persist`: the snapshot is the value being sent, restored if it fails.
      const previous = savedRef.current[key];
      const sent: SavedAnswer = { value: meta, filePath: path };
      savedRef.current[key] = sent;
      const res = await saveKycAnswer({ key, value: meta as never, filePath: path });
      if (!res.ok) {
        if (savedRef.current[key] === sent) {
          if (previous) savedRef.current[key] = previous;
          else delete savedRef.current[key];
        }
        toast.error('The file uploaded but could not be saved', { description: res.error });
        setErrors((e) => ({ ...e, [key]: res.error }));
      } else {
        toast.success('File uploaded');
      }
    } catch (e) {
      toast.error('Could not upload that file', {
        description: e instanceof Error ? e.message : 'Try again.',
      });
    } finally {
      setUploading((u) => ({ ...u, [key]: false }));
    }
    void requirementId;
  };

  const goNext = () => {
    if (current) onBlurSave(current.key as string);
    setStepIndex((i) => Math.min(i + 1, steps.length));
  };
  const goBack = () => setStepIndex((i) => Math.max(i - 1, 0));
  const goToStep = (i: number) => {
    if (current) onBlurSave(current.key as string);
    setStepIndex(i);
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    const res = await submitKyc();
    setSubmitting(false);
    if (!res.ok) {
      toast.error('Could not submit', { description: res.error });
      return;
    }
    toast.success('Submitted for review', {
      // `kyc.review_turnaround_text` (W6): no promise when ops have cleared it.
      description: turnaround ? `We usually review within ${turnaround}.` : undefined,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {banner}

      <div className="flex items-center gap-3">
        <div className="bg-surface-2 h-2 flex-1 overflow-hidden rounded-full">
          <div
            className="bg-accent h-full rounded-full transition-[width]"
            style={{
              width: `${steps.length ? Math.round((answeredCount / steps.length) * 100) : 0}%`,
            }}
          />
        </div>
        <span className="text-meta shrink-0">
          {answeredCount} of {steps.length} answered
        </span>
      </div>

      <div
        className="scrollbar-none flex gap-1.5 overflow-x-auto pb-1"
        role="tablist"
        aria-label="Steps"
      >
        {steps.map((r, i) => {
          const key = r.key as string;
          const done = isAnswered(answers[key] ?? { value: null, filePath: null, fileMeta: null });
          const active = i === stepIndex;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => goToStep(i)}
              title={r.label ?? key}
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold transition-colors',
                active
                  ? 'bg-accent text-on-accent'
                  : done
                    ? 'bg-good-soft text-good-ink'
                    : 'bg-surface-2 text-text-muted',
              )}
            >
              {done && !active ? <CheckIcon className="size-3.5" /> : i + 1}
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={isReview}
          onClick={() => goToStep(steps.length)}
          title="Review"
          className={cn(
            'grid h-7 shrink-0 place-items-center rounded-full px-3 text-[12px] font-semibold transition-colors',
            isReview ? 'bg-accent text-on-accent' : 'bg-surface-2 text-text-muted',
          )}
        >
          Review
        </button>
      </div>

      {!isReview && current ? (
        <Card as="section" className="flex flex-col gap-4">
          <CardHeader>
            <div>
              <CardTitle>{current.label}</CardTitle>
              <CardMeta>
                Step {stepIndex + 1} of {steps.length}
              </CardMeta>
            </div>
          </CardHeader>
          <KycField
            id={`kyc-${current.key}`}
            type={isKycFieldType(current.type) ? current.type : 'text'}
            label={current.label ?? current.key ?? ''}
            help={current.help}
            required={Boolean(current.required)}
            options={current.options}
            answer={
              answers[current.key as string] ?? { value: null, filePath: null, fileMeta: null }
            }
            error={errors[current.key as string]}
            disabled={saving[current.key as string]}
            uploading={uploading[current.key as string]}
            onChange={(v) => onChange(current.key as string, v)}
            onFile={(f) => onFile(current.key as string, current.key as string, f)}
            onViewFile={
              answers[current.key as string]?.filePath
                ? () => void openKycFileInTab(answers[current.key as string]!.filePath as string)
                : undefined
            }
          />
          <div className="flex items-center justify-between pt-1">
            <Button type="button" variant="outline" onClick={goBack} disabled={stepIndex === 0}>
              <ChevronLeftIcon className="size-4" /> Back
            </Button>
            <Button type="button" onClick={goNext}>
              Next <ChevronRightIcon className="size-4" />
            </Button>
          </div>
        </Card>
      ) : (
        <Card as="section" className="flex flex-col gap-4">
          <CardHeader>
            <div>
              <CardTitle>Review your answers</CardTitle>
              <CardMeta>Check everything before you submit.</CardMeta>
            </div>
          </CardHeader>
          <div className="divide-hairline flex flex-col divide-y">
            {steps.map((r, i) => {
              const key = r.key as string;
              const a = answers[key] ?? { value: null, filePath: null, fileMeta: null };
              const done = isAnswered(a);
              return (
                <div key={key} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <span
                    className={cn(
                      'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full',
                      done ? 'bg-good-soft text-good-ink' : 'bg-danger-soft text-danger',
                    )}
                  >
                    {done ? (
                      <CheckIcon className="size-3.5" />
                    ) : (
                      <CircleAlertIcon className="size-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-medium">
                      {r.label}
                      {r.required && !done && <span className="text-danger ml-1">— required</span>}
                    </p>
                    <p className="text-text-muted truncate text-[13px]">{reviewValue(r, a)}</p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" onClick={() => goToStep(i)}>
                    <PencilIcon className="size-3.5" /> Edit
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => goToStep(Math.max(steps.length - 1, 0))}
            >
              <ChevronLeftIcon className="size-4" /> Back
            </Button>
            <Button type="button" onClick={handleSubmit} disabled={!canSubmit || submitting}>
              {submitting ? 'Submitting…' : 'Submit for review'}
            </Button>
          </div>
          {!canSubmit && (
            <p className="text-meta text-danger">
              Finish the required steps first — {missing.length} left.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
