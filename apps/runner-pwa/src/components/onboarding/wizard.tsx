'use client';

/**
 * The Know-Your-Rider wizard: one step per active `kyc_requirements` row
 * (whatever the admin has configured, in `sort_order`), then a review step,
 * then submit. Renders whenever the rider is allowed to edit (`not_started`,
 * `in_progress`, `changes_requested`, `rejected` — `runner_save_kyc_answer`
 * refuses the rest).
 *
 * This is the same "step machine, one action, one step at a time" grammar
 * `01-DESIGN.md` §9 specifies for the delivery flow: the forward button is a
 * full-width `<PrimaryAction>` whose label *is* the instruction ("Next",
 * "Submit for review"), because getting through this gate is the single most
 * consequential thing a new rider does in this app.
 */
import * as React from 'react';
import { CheckIcon, ChevronLeftIcon, CircleAlertIcon, PencilIcon } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/oso/surface';
import { PrimaryAction } from '@/components/oso/primary-action';
import { toast } from '@/components/oso/toast';
import { cn } from '@/lib/utils';
import { getKycFileUrl, saveKycAnswer, submitKyc } from '@/app/(runner)/onboarding/_lib/actions';
import { KycField, type KycFieldValue } from '@/components/onboarding/kyc-field';
import {
  fileNameFromPath,
  isKycFieldType,
  parseKycFileMeta,
  parseKycOptions,
  type KycProgressRow,
} from '@/components/onboarding/types';

interface WizardProps {
  runnerId: string;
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
  // `runner_kyc_progress.is_answered` treats a saved `false` as answered — only
  // a genuinely missing row (SQL null via the left join) means "not answered".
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

function isAnswered(v: KycFieldValue): boolean {
  if (v.filePath) return true;
  if (v.value === null || v.value === undefined) return false;
  if (v.value === '') return false;
  return true;
}

export function KycWizard({
  runnerId,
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
  const [advancing, setAdvancing] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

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
      const res = await saveKycAnswer({
        key,
        value: (patch.value !== undefined ? patch.value : next.value) as never,
        filePath: patch.filePath !== undefined ? patch.filePath : next.filePath,
      });
      setSaving((s) => ({ ...s, [key]: false }));
      if (!res.ok) {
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

  // Checkbox and select answers save the moment they change — there is no
  // "blur" for a toggle, and waiting for Next would mean a rider who closes
  // the tab right after ticking "I accept the terms" loses that tick.
  const onChangeAndSave = (key: string, value: string | number | boolean | null) => {
    onChange(key, value);
    void persist(key, { value });
  };

  const onFile = async (key: string, file: File) => {
    setUploading((u) => ({ ...u, [key]: true }));
    try {
      const sb = createBrowserClient();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120);
      const path = `${runnerId}/${key}/${Date.now()}-${safeName}`;
      const { error } = await sb.storage
        .from('runner-kyc')
        .upload(path, file, { upsert: true, contentType: file.type || undefined });
      if (error) throw error;
      const meta = { name: file.name, size: file.size, mime: file.type || undefined };
      setAnswers((a) => ({
        ...a,
        [key]: { value: meta as never, filePath: path, fileMeta: meta },
      }));
      const res = await saveKycAnswer({ key, value: meta as never, filePath: path });
      if (!res.ok) {
        toast.error('The file uploaded but could not be saved', { description: res.error });
        setErrors((e) => ({ ...e, [key]: res.error }));
      } else {
        toast.success('File uploaded');
      }
    } catch (e) {
      toast.error('Could not upload that file', {
        description: e instanceof Error ? e.message : 'Check your connection and try again.',
      });
    } finally {
      setUploading((u) => ({ ...u, [key]: false }));
    }
  };

  const onViewFile = async (path: string) => {
    // Open the tab synchronously, in the same tick as the tap — a signed URL
    // fetched first and opened after an `await` has lost the click's "user
    // activation" by the time it resolves, and Chrome and Safari both then
    // silently swallow the `window.open` (confirmed on this exact call).
    // Point the blank tab at the signed URL once it comes back instead, which
    // needs a real handle back — `noopener` returns `null` and defeats this.
    const tab = window.open('', '_blank');
    const res = await getKycFileUrl({ path });
    if (!res.ok) {
      tab?.close();
      toast.error('Could not open that file', { description: res.error });
      return;
    }
    if (tab) {
      tab.opener = null;
      tab.location.href = res.data;
    } else {
      window.open(res.data, '_blank', 'noopener,noreferrer');
    }
  };

  const goNext = async () => {
    if (!current) return;
    const key = current.key as string;
    setAdvancing(true);
    const ok = await persist(key, {});
    setAdvancing(false);
    // Only advance once the save actually lands — a dropped connection must
    // never look like progress. The error is already visible under the field;
    // the rider fixes it (or just retries) and presses Next again.
    if (ok) setStepIndex((i) => Math.min(i + 1, steps.length));
  };
  const goBack = () => setStepIndex((i) => Math.max(i - 1, 0));
  const goToStep = (i: number) => setStepIndex(i);

  const handleSubmit = async () => {
    setSubmitting(true);
    const res = await submitKyc();
    setSubmitting(false);
    if (!res.ok) {
      toast.error('Could not submit', { description: res.error });
      return;
    }
    toast.success('Sent for review', {
      // `kyc.review_turnaround_text` (W6): no promise when ops have cleared it.
      description: turnaround ? `We usually check new riders within ${turnaround}.` : undefined,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {banner}

      <div className="flex items-center gap-3">
        <div className="bg-panel-2 h-2 flex-1 overflow-hidden rounded-full">
          <div
            className="bg-go h-full rounded-full transition-[width]"
            style={{
              width: `${steps.length ? Math.round((answeredCount / steps.length) * 100) : 0}%`,
            }}
          />
        </div>
        <span className="text-meta shrink-0">
          {answeredCount} of {steps.length} done
        </span>
      </div>

      {/*
        The dots are a compact 32px overview by design — nine of them plus
        Review need to read at a glance — but §8 sets 48px as the tap-target
        floor "no exceptions, including icon buttons". Each button is the
        full 48px hit area; the small dot is a purely visual span centred
        inside it, the same trick `<InfoHint>` uses for its icon trigger.
      */}
      <div
        className="scrollbar-none -mx-1 flex overflow-x-auto pb-1"
        role="tablist"
        aria-label="Steps"
      >
        {steps.map((r, i) => {
          const key = r.key as string;
          const done = isAnswered(answers[key] ?? { value: null, filePath: null, fileMeta: null });
          const active = i === stepIndex && !isReview;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => goToStep(i)}
              title={r.label ?? key}
              className="grid size-12 shrink-0 place-items-center"
            >
              <span
                className={cn(
                  'grid size-8 place-items-center rounded-full text-[13px] font-semibold transition-colors',
                  active
                    ? 'bg-ink text-panel'
                    : done
                      ? 'bg-go-wash text-go-ink'
                      : 'bg-panel-2 text-ink-3',
                )}
              >
                {done && !active ? <CheckIcon className="size-3.5" /> : i + 1}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={isReview}
          onClick={() => goToStep(steps.length)}
          title="Review"
          className="grid h-12 shrink-0 place-items-center px-1"
        >
          <span
            className={cn(
              'grid h-8 shrink-0 place-items-center rounded-full px-3 text-[13px] font-semibold transition-colors',
              isReview ? 'bg-ink text-panel' : 'bg-panel-2 text-ink-3',
            )}
          >
            Review
          </span>
        </button>
      </div>

      {!isReview && current ? (
        <Card as="section" className="flex flex-col gap-4">
          <p className="text-meta">
            Step {stepIndex + 1} of {steps.length}
          </p>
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
            disabled={saving[current.key as string] || advancing}
            uploading={uploading[current.key as string]}
            onChange={(v) => {
              const type = current.type;
              // Checkbox saves immediately; everything else saves when the
              // rider moves on (goNext), so a fast typist is not firing a
              // request per keystroke.
              if (type === 'checkbox' || type === 'select') {
                onChangeAndSave(current.key as string, v);
              } else {
                onChange(current.key as string, v);
              }
            }}
            onFile={(f) => onFile(current.key as string, f)}
            onViewFile={
              answers[current.key as string]?.filePath
                ? () => onViewFile(answers[current.key as string]!.filePath as string)
                : undefined
            }
          />
          <div className="flex flex-col gap-2.5 pt-1">
            <PrimaryAction
              onClick={goNext}
              pending={advancing}
              pendingLabel="Saving…"
              tone="outline"
            >
              {stepIndex === steps.length - 1 ? 'Review your answers' : 'Next'}
            </PrimaryAction>
            {stepIndex > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                block
                onClick={goBack}
                disabled={advancing}
              >
                <ChevronLeftIcon className="size-4" /> Back
              </Button>
            )}
          </div>
        </Card>
      ) : (
        <Card as="section" className="flex flex-col gap-4">
          <CardHeader>
            <div>
              <CardTitle>Review your answers</CardTitle>
              <CardMeta>Check everything before you send it in</CardMeta>
            </div>
          </CardHeader>
          <div className="divide-edge flex flex-col divide-y">
            {steps.map((r, i) => {
              const key = r.key as string;
              const a = answers[key] ?? { value: null, filePath: null, fileMeta: null };
              const done = isAnswered(a);
              return (
                <div key={key} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <span
                    className={cn(
                      'mt-0.5 grid size-6 shrink-0 place-items-center rounded-full',
                      done ? 'bg-go-wash text-go-ink' : 'bg-stop-wash text-stop-ink',
                    )}
                  >
                    {done ? (
                      <CheckIcon className="size-3.5" />
                    ) : (
                      <CircleAlertIcon className="size-3.5" />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-ink text-[14.5px] font-medium">
                      {r.label}
                      {r.required && !done && (
                        <span className="text-stop-ink ml-1.5 text-[13px]">— required</span>
                      )}
                    </p>
                    <p className="text-ink-2 truncate text-[13.5px]">{reviewValue(r, a)}</p>
                  </div>
                  <Button type="button" variant="ghost" onClick={() => goToStep(i)}>
                    <PencilIcon className="size-3.5" /> Edit
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="flex flex-col gap-2.5 pt-1">
            <PrimaryAction
              onClick={handleSubmit}
              disabled={!canSubmit}
              pending={submitting}
              pendingLabel="Sending…"
            >
              Submit for review
            </PrimaryAction>
            <Button
              type="button"
              variant="ghost"
              size="lg"
              block
              onClick={() => goToStep(Math.max(steps.length - 1, 0))}
              disabled={submitting}
            >
              <ChevronLeftIcon className="size-4" /> Back
            </Button>
          </div>
          {!canSubmit && (
            <p className="text-stop-ink text-[13.5px] font-medium">
              Finish the required steps first — {missing.length} left.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
