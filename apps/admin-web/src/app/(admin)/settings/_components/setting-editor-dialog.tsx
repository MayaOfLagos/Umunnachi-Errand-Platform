'use client';

/**
 * The type-aware settings editor.
 *
 * One dialog serves all 44 keys. `key-meta.ts` says what type a key holds,
 * `_lib/schemas.ts` turns the inputs into a validated JSON value, and this file
 * picks the controls: naira for kobo, a % field for percentages, a time field
 * for HH:MM, a Switch for booleans, an ordered list for the dispatch radii, a
 * labelled grid for fixed-key objects, a village picker for surge zones, and a
 * validated JSON textarea for anything the registry has not met before.
 *
 * The value is one field of one type chosen at run time, so validation runs
 * through zod directly (in `_lib/schemas.ts`) rather than through a
 * react-hook-form resolver built around a fixed shape.
 */

import * as React from 'react';
import { InfoIcon, PlusIcon, ShieldCheckIcon, XIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import {
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from '@/components/admin/responsive-dialog';
import { isSecretShapedKey, metaFor } from '@/components/settings/key-meta';
import { SettingValue } from '@/components/settings/setting-value';
import { updateSetting } from '../_lib/actions';
import {
  draftFromValue,
  sameValue,
  valueFromDraft,
  type Draft,
  type ParseResult,
} from '../_lib/schemas';
import type { SettingRow } from '../_lib/queries';

const TIMEZONES = [
  'Africa/Lagos',
  'Africa/Accra',
  'Africa/Abidjan',
  'Africa/Johannesburg',
  'Africa/Nairobi',
  'Europe/London',
  'America/New_York',
  'UTC',
];

export interface SettingEditorDialogProps {
  /** The row being edited; `null` closes the dialog. */
  row: SettingRow | null;
  onClose: () => void;
  /** Village names from the `villages` table, for the surge-zone editor. */
  villages: string[];
}

export function SettingEditorDialog({ row, onClose, villages }: SettingEditorDialogProps) {
  return (
    <ResponsiveDialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        {row && <EditorBody key={row.key} row={row} villages={villages} onClose={onClose} />}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

function EditorBody({
  row,
  villages,
  onClose,
}: {
  row: SettingRow;
  villages: string[];
  onClose: () => void;
}) {
  const meta = metaFor(row.key);
  const fieldId = React.useId();
  const [draft, setDraft] = React.useState<Draft>(() => draftFromValue(meta.type, row.value));
  const [note, setNote] = React.useState('');
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [touched, setTouched] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const parsed: ParseResult = React.useMemo(
    () => valueFromDraft(meta.type, draft),
    [meta.type, draft],
  );
  const unchanged = parsed.ok && sameValue(parsed.value, row.value);
  const consequence = parsed.ok ? (meta.consequence?.(parsed.value) ?? null) : null;
  const dual = row.requires_dual_approval === true;
  const hasOpenProposal = Boolean(row.pending_id);

  // Belt and braces: the guard also lives in the action and in the RPC.
  if (isSecretShapedKey(row.key)) {
    return (
      <>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>This key cannot be edited</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            <code className="font-mono">{row.key}</code> is named like a credential. Secrets live in
            .env, never in the settings table.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline">Close</Button>
          </ResponsiveDialogClose>
        </ResponsiveDialogFooter>
      </>
    );
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (!parsed.ok || unchanged || isPending) return;
    setSubmitError(null);
    startTransition(async () => {
      const result = await updateSetting({ key: row.key, value: parsed.value, note });
      if (!result.ok) {
        setSubmitError(result.error);
        toast.add({ title: 'Not saved', description: result.error, type: 'error' });
        return;
      }
      const data = result.data;
      if (data.status === 'pending') {
        toast.add({
          title: 'Sent for second-admin approval',
          description: `${meta.label} will change once another admin approves it.`,
          type: 'info',
        });
      } else if (data.status === 'unchanged') {
        toast.add({
          title: 'Nothing changed',
          description: 'The value you saved is the value that was already there.',
          type: 'info',
        });
      } else {
        toast.add({
          title: 'Setting saved',
          description: `${meta.label} takes effect immediately.`,
          type: 'success',
        });
      }
      onClose();
    });
  };

  const showError = touched && !parsed.ok;

  return (
    <form onSubmit={submit} className="contents">
      <ResponsiveDialogHeader>
        <ResponsiveDialogTitle>{meta.label}</ResponsiveDialogTitle>
        <ResponsiveDialogDescription>
          {meta.help ?? row.description ?? 'No description recorded for this key.'}
        </ResponsiveDialogDescription>
      </ResponsiveDialogHeader>

      <ResponsiveDialogBody>
        <div className="flex flex-wrap items-center gap-1.5">
          <code className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 font-mono text-xs">
            {row.key}
          </code>
          {dual && (
            <Badge variant="outline" className="gap-1">
              <ShieldCheckIcon className="size-3" />
              Two admins
            </Badge>
          )}
          {row.is_public && <Badge variant="secondary">Public</Badge>}
        </div>

        {hasOpenProposal && (
          <Alert>
            <InfoIcon />
            <AlertTitle>There is already a proposal waiting on this key</AlertTitle>
            <AlertDescription>
              {row.pending_by_name ?? 'Another admin'} proposed a change that has not been resolved.
              Approve or reject it at the top of the page before proposing another.
            </AlertDescription>
          </Alert>
        )}

        <div className="text-sm">
          <span className="text-muted-foreground">Current value</span>
          <div className="mt-1">
            <SettingValue value={row.value} type={meta.type} />
          </div>
        </div>

        <Field data-invalid={showError || undefined}>
          <FieldLabel htmlFor={`${fieldId}-value`}>New value</FieldLabel>
          <DraftEditor
            id={`${fieldId}-value`}
            draft={draft}
            setDraft={(next) => {
              setTouched(true);
              setDraft(next);
            }}
            meta={meta}
            villages={villages}
            disabled={isPending}
            invalid={showError}
          />
          {/* Not a FieldDescription: that renders a <p>, and object values render a <dl>. */}
          {parsed.ok && !unchanged && meta.type.kind !== 'boolean' && (
            <div className="text-muted-foreground flex flex-wrap items-baseline gap-1.5 text-sm">
              <span>Saves as</span>
              <SettingValue value={parsed.value} type={meta.type} />
            </div>
          )}
          {unchanged && <FieldDescription>Same as the current value.</FieldDescription>}
          {showError && <FieldError>{parsed.error}</FieldError>}
        </Field>

        {consequence && (
          <Alert variant={meta.key === 'dispatch.offer_ttl_seconds' ? 'destructive' : 'default'}>
            <InfoIcon />
            <AlertDescription>{consequence}</AlertDescription>
          </Alert>
        )}

        {dual && (
          <Field>
            <FieldLabel htmlFor={`${fieldId}-note`}>Why (optional)</FieldLabel>
            <Textarea
              id={`${fieldId}-note`}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="The approving admin sees this."
              rows={2}
              maxLength={280}
              disabled={isPending}
            />
            <FieldDescription>
              This change needs a second admin. You will not be able to approve it yourself.
            </FieldDescription>
          </Field>
        )}

        {submitError && (
          <p role="alert" className="text-destructive text-sm">
            {submitError}
          </p>
        )}
      </ResponsiveDialogBody>

      <ResponsiveDialogFooter>
        <ResponsiveDialogClose asChild>
          <Button type="button" variant="outline" disabled={isPending}>
            Cancel
          </Button>
        </ResponsiveDialogClose>
        {/* A second proposal on the same key is refused by the RPC (`pending_exists`),
            so do not offer a button that is guaranteed to fail. */}
        <Button
          type="submit"
          disabled={isPending || !parsed.ok || unchanged || (dual && hasOpenProposal)}
        >
          {isPending && <Spinner />}
          {dual && hasOpenProposal
            ? 'Resolve the open proposal first'
            : dual
              ? 'Send for approval'
              : 'Save'}
        </Button>
      </ResponsiveDialogFooter>
    </form>
  );
}

// ---------------------------------------------------------------------------
// The controls, one per draft shape
// ---------------------------------------------------------------------------

interface DraftEditorProps {
  id: string;
  draft: Draft;
  setDraft: (next: Draft) => void;
  meta: ReturnType<typeof metaFor>;
  villages: string[];
  disabled?: boolean;
  invalid?: boolean;
}

function DraftEditor({ id, draft, setDraft, meta, villages, disabled, invalid }: DraftEditorProps) {
  const type = meta.type;

  if (draft.kind === 'boolean') {
    return (
      <div className="flex items-center gap-3">
        <Switch
          id={id}
          checked={draft.on}
          onCheckedChange={(on) => setDraft({ kind: 'boolean', on })}
          disabled={disabled}
        />
        <span className="text-sm">{draft.on ? 'On' : 'Off'}</span>
      </div>
    );
  }

  if (draft.kind === 'list') {
    const unit = type.kind === 'numberList' ? (type.unit ?? '') : '';
    const maxItems = type.kind === 'numberList' ? (type.maxItems ?? 10) : 10;
    return (
      <div className="flex flex-col gap-2">
        {draft.items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <span className="text-muted-foreground w-16 shrink-0 text-xs">Attempt {index + 1}</span>
            <InputGroup className="flex-1">
              <InputGroupInput
                id={index === 0 ? id : undefined}
                value={item}
                inputMode="numeric"
                disabled={disabled}
                aria-invalid={invalid || undefined}
                aria-label={`Radius for attempt ${index + 1}`}
                onChange={(e) => {
                  const items = [...draft.items];
                  items[index] = e.target.value;
                  setDraft({ kind: 'list', items });
                }}
              />
              {unit && <InputGroupAddon align="inline-end">{unit}</InputGroupAddon>}
            </InputGroup>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove attempt ${index + 1}`}
              disabled={disabled || draft.items.length <= 1}
              onClick={() =>
                setDraft({ kind: 'list', items: draft.items.filter((_, i) => i !== index) })
              }
            >
              <XIcon />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={disabled || draft.items.length >= maxItems}
          onClick={() => setDraft({ kind: 'list', items: [...draft.items, ''] })}
        >
          <PlusIcon />
          Add an attempt
        </Button>
      </div>
    );
  }

  if (draft.kind === 'map' && type.kind === 'villageMultipliers') {
    const used = new Set(draft.entries.map((e) => e.key));
    const available = villages.filter((v) => !used.has(v));
    return (
      <div className="flex flex-col gap-2">
        {draft.entries.length === 0 && (
          <p className="text-muted-foreground text-sm">
            No village is surging. Add one to charge above the standard fee there.
          </p>
        )}
        {draft.entries.map((entry, index) => (
          <div key={index} className="flex items-center gap-2">
            <NativeSelect
              className="flex-1"
              value={entry.key}
              disabled={disabled}
              aria-label={`Village ${index + 1}`}
              onChange={(e) => {
                const entries = [...draft.entries];
                entries[index] = { key: e.target.value, value: entry.value };
                setDraft({ kind: 'map', entries });
              }}
            >
              {!villages.includes(entry.key) && entry.key !== '' && (
                <NativeSelectOption value={entry.key}>{entry.key}</NativeSelectOption>
              )}
              {entry.key === '' && <NativeSelectOption value="">Pick a village</NativeSelectOption>}
              {villages.map((v) => (
                <NativeSelectOption key={v} value={v} disabled={used.has(v) && v !== entry.key}>
                  {v}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <InputGroup className="w-28">
              <InputGroupAddon>×</InputGroupAddon>
              <InputGroupInput
                id={index === 0 ? id : undefined}
                value={entry.value}
                inputMode="decimal"
                disabled={disabled}
                aria-label={`Multiplier for ${entry.key || 'this village'}`}
                aria-invalid={invalid || undefined}
                onChange={(e) => {
                  const entries = [...draft.entries];
                  entries[index] = { key: entry.key, value: e.target.value };
                  setDraft({ kind: 'map', entries });
                }}
              />
            </InputGroup>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove ${entry.key || 'village'}`}
              disabled={disabled}
              onClick={() =>
                setDraft({ kind: 'map', entries: draft.entries.filter((_, i) => i !== index) })
              }
            >
              <XIcon />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          disabled={disabled || available.length === 0}
          onClick={() =>
            setDraft({
              kind: 'map',
              entries: [...draft.entries, { key: available[0] ?? '', value: '1.5' }],
            })
          }
        >
          <PlusIcon />
          Add a village
        </Button>
      </div>
    );
  }

  if (draft.kind === 'map' && type.kind === 'map') {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {draft.entries.map((entry, index) => (
          <Field key={entry.key}>
            <FieldLabel
              htmlFor={`${id}-${entry.key}`}
              className="text-muted-foreground text-xs capitalize"
            >
              {type.entryLabels?.[entry.key] ?? entry.key.replace(/_/g, ' ')}
            </FieldLabel>
            <InputGroup>
              {type.entryType === 'kobo' && <InputGroupAddon>₦</InputGroupAddon>}
              <InputGroupInput
                id={`${id}-${entry.key}`}
                value={entry.value}
                inputMode="decimal"
                disabled={disabled}
                aria-invalid={invalid || undefined}
                onChange={(e) => {
                  const entries = [...draft.entries];
                  entries[index] = { key: entry.key, value: e.target.value };
                  setDraft({ kind: 'map', entries });
                }}
              />
              {type.entryType === 'percent' && (
                <InputGroupAddon align="inline-end">%</InputGroupAddon>
              )}
            </InputGroup>
          </Field>
        ))}
      </div>
    );
  }

  if (draft.kind === 'json') {
    return (
      <>
        <Textarea
          id={id}
          value={draft.text}
          rows={6}
          spellCheck={false}
          className="font-mono text-xs"
          disabled={disabled}
          aria-invalid={invalid || undefined}
          onChange={(e) => setDraft({ kind: 'json', text: e.target.value })}
        />
        <FieldDescription>
          This key has no editor of its own yet, so it is edited as raw JSON. It must parse before
          it can be saved.
        </FieldDescription>
      </>
    );
  }

  if (draft.kind !== 'scalar') {
    // The draft shape and the value type disagree — only reachable if the
    // registry changed underneath an open dialog. Say so rather than render
    // an input that would save the wrong shape.
    return (
      <p className="text-muted-foreground text-sm">
        This value cannot be edited here. Close the dialog and reload the page.
      </p>
    );
  }

  // Scalars
  if (type.kind === 'timezone') {
    const known = TIMEZONES.includes(draft.text);
    return (
      <NativeSelect
        id={id}
        value={draft.text}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(e) => setDraft({ kind: 'scalar', text: e.target.value })}
      >
        {!known && draft.text !== '' && (
          <NativeSelectOption value={draft.text}>{draft.text}</NativeSelectOption>
        )}
        {TIMEZONES.map((tz) => (
          <NativeSelectOption key={tz} value={tz}>
            {tz}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    );
  }

  if (type.kind === 'time') {
    return (
      <Input
        id={id}
        type="time"
        value={draft.text}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        className="w-40"
        onChange={(e) => setDraft({ kind: 'scalar', text: e.target.value })}
      />
    );
  }

  const prefix = type.kind === 'kobo' ? '₦' : type.kind === 'multiplier' ? '×' : null;
  const suffix =
    type.kind === 'percent' ? '%' : type.kind === 'integer' ? (type.unit ?? null) : null;
  const inputMode =
    type.kind === 'kobo' || type.kind === 'percent' || type.kind === 'multiplier'
      ? 'decimal'
      : type.kind === 'integer'
        ? 'numeric'
        : type.kind === 'phone'
          ? 'tel'
          : 'text';

  if (!prefix && !suffix) {
    return (
      <Input
        id={id}
        value={draft.text}
        inputMode={inputMode}
        placeholder={type.kind === 'text' ? type.placeholder : '+2348012345678'}
        maxLength={type.kind === 'text' ? type.maxLength : undefined}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(e) => setDraft({ kind: 'scalar', text: e.target.value })}
      />
    );
  }

  return (
    <InputGroup>
      {prefix && <InputGroupAddon>{prefix}</InputGroupAddon>}
      <InputGroupInput
        id={id}
        value={draft.text}
        inputMode={inputMode}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(e) => setDraft({ kind: 'scalar', text: e.target.value })}
      />
      {suffix && <InputGroupAddon align="inline-end">{suffix}</InputGroupAddon>}
    </InputGroup>
  );
}
