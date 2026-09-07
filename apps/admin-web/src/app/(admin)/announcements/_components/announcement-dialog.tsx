'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { PencilLineIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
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
import { MarkdownPreview } from '@/components/admin/markdown-preview';
import { StatusBadge } from '@/components/admin/status-badge';
import { APP_ROLE } from '@/lib/status';
import { upsertAnnouncement } from '../_lib/actions';
import type { AnnouncementRow } from '../_lib/queries';
import {
  AUDIENCE_ROLES,
  announcementFormSchema,
  type AnnouncementFormValues,
} from '../_lib/schemas';

export interface AnnouncementDialogProps {
  /** `null`/absent = create a new announcement; a row = edit it. */
  announcement?: AnnouncementRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function nowLocal(): string {
  return toDatetimeLocal(new Date().toISOString());
}

function defaultsFor(announcement: AnnouncementRow | null | undefined): AnnouncementFormValues {
  if (!announcement) {
    return {
      title: '',
      body_md: '',
      audience: ['customer'],
      starts_at: nowLocal(),
      ends_at: '',
      is_active: true,
    };
  }
  return {
    id: announcement.id ?? undefined,
    title: announcement.title ?? '',
    body_md: announcement.body_md ?? '',
    audience: (announcement.audience ?? ['customer']) as AnnouncementFormValues['audience'],
    starts_at: toDatetimeLocal(announcement.starts_at) || nowLocal(),
    ends_at: toDatetimeLocal(announcement.ends_at),
    is_active: announcement.is_active ?? true,
  };
}

/**
 * Create/edit `ResponsiveDialog`. The body field toggles between raw markdown and a
 * "how it looks" banner preview — audience badges, bold title, `MarkdownPreview` body —
 * which doubles as the safe-subset markdown check (no raw HTML/script renders, ever).
 */
export function AnnouncementDialog({ announcement, open, onOpenChange }: AnnouncementDialogProps) {
  const isEdit = Boolean(announcement);
  const form = useForm<AnnouncementFormValues>({
    resolver: zodResolver(announcementFormSchema),
    defaultValues: defaultsFor(announcement),
  });
  const { register, handleSubmit, watch, setValue, formState, reset } = form;
  const { errors, isSubmitting } = formState;
  const [tab, setTab] = React.useState<'write' | 'preview'>('write');

  // Fresh defaults each time a different row (or "new") opens; ids differ by row/create.
  React.useEffect(() => {
    if (open) {
      reset(defaultsFor(announcement));
      setTab('write');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, announcement?.id]);

  const audience = watch('audience') ?? [];
  const title = watch('title');
  const body = watch('body_md');

  const toggleRole = (role: (typeof AUDIENCE_ROLES)[number], checked: boolean) => {
    setValue('audience', checked ? [...audience, role] : audience.filter((r) => r !== role), {
      shouldValidate: true,
      shouldDirty: true,
    });
  };

  const onSubmit = handleSubmit(async (values) => {
    const result = await upsertAnnouncement(values);
    if (!result.ok) {
      toast.add({ title: "Couldn't save announcement", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: isEdit ? 'Announcement updated' : 'Announcement created',
      description: values.title,
      type: 'success',
    });
    onOpenChange(false);
  });

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-xl">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle className="flex items-center gap-2">
            {isEdit ? <PencilLineIcon className="size-4" /> : <PlusIcon className="size-4" />}
            {isEdit ? 'Edit announcement' : 'New announcement'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Shows as an in-app banner to the audience you pick, within the window below.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="announcement-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <Field data-invalid={errors.title ? true : undefined}>
                <FieldLabel htmlFor="announcement-title">Title</FieldLabel>
                <Input
                  id="announcement-title"
                  placeholder="Market day delivery slots are open"
                  disabled={isSubmitting}
                  aria-invalid={errors.title ? true : undefined}
                  {...register('title')}
                />
                <FieldError errors={[errors.title]} />
              </Field>

              <Field data-invalid={errors.body_md ? true : undefined}>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="announcement-body">Body (Markdown)</FieldLabel>
                  <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
                    value={tab}
                    onValueChange={(v) => v && setTab(v as 'write' | 'preview')}
                  >
                    <ToggleGroupItem value="write">Write</ToggleGroupItem>
                    <ToggleGroupItem value="preview">Preview</ToggleGroupItem>
                  </ToggleGroup>
                </div>
                {tab === 'write' ? (
                  <Textarea
                    id="announcement-body"
                    rows={6}
                    placeholder={
                      'Headings, **bold**, [links](https://…) and lists only — plain text is fine too.'
                    }
                    disabled={isSubmitting}
                    aria-invalid={errors.body_md ? true : undefined}
                    {...register('body_md')}
                  />
                ) : (
                  <div className="border-primary bg-muted/30 flex flex-col gap-2 rounded-lg border-y border-l-4 border-r p-4">
                    <div className="flex flex-wrap gap-1">
                      {audience.length > 0 ? (
                        audience.map((role) => <StatusBadge key={role} kind="role" value={role} />)
                      ) : (
                        <span className="text-muted-foreground text-xs">
                          No audience picked yet
                        </span>
                      )}
                    </div>
                    <p className="text-base font-semibold">{title || 'Announcement title'}</p>
                    <MarkdownPreview body={body || '_Nothing to preview yet._'} />
                  </div>
                )}
                <FieldDescription>
                  Rendered as a safe subset only — headings, bold, links and lists. No raw HTML.
                </FieldDescription>
                <FieldError errors={[errors.body_md]} />
              </Field>

              <FieldSet>
                <FieldLegend variant="label">Audience</FieldLegend>
                <div className="flex flex-wrap gap-4">
                  {AUDIENCE_ROLES.map((role) => (
                    <FieldLabel
                      key={role}
                      className="w-fit flex-row items-center gap-2 font-normal"
                    >
                      <Checkbox
                        checked={audience.includes(role)}
                        disabled={isSubmitting}
                        onCheckedChange={(checked) => toggleRole(role, checked === true)}
                      />
                      {APP_ROLE[role].label}
                    </FieldLabel>
                  ))}
                </div>
                <FieldError errors={[errors.audience]} />
              </FieldSet>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={errors.starts_at ? true : undefined}>
                  <FieldLabel htmlFor="announcement-starts">Starts</FieldLabel>
                  <Input
                    id="announcement-starts"
                    type="datetime-local"
                    disabled={isSubmitting}
                    aria-invalid={errors.starts_at ? true : undefined}
                    {...register('starts_at')}
                  />
                  <FieldError errors={[errors.starts_at]} />
                </Field>
                <Field data-invalid={errors.ends_at ? true : undefined}>
                  <FieldLabel htmlFor="announcement-ends">Ends (optional)</FieldLabel>
                  <Input
                    id="announcement-ends"
                    type="datetime-local"
                    disabled={isSubmitting}
                    aria-invalid={errors.ends_at ? true : undefined}
                    {...register('ends_at')}
                  />
                  <FieldError errors={[errors.ends_at]} />
                </Field>
              </div>

              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor="announcement-active">Active</FieldLabel>
                  <FieldDescription>
                    Inactive announcements never show, even inside their window.
                  </FieldDescription>
                </FieldContent>
                <Switch
                  id="announcement-active"
                  checked={watch('is_active')}
                  disabled={isSubmitting}
                  onCheckedChange={(checked) => setValue('is_active', checked)}
                />
              </Field>
            </FieldGroup>
          </form>
        </ResponsiveDialogBody>

        <ResponsiveDialogFooter>
          <ResponsiveDialogClose asChild>
            <Button variant="outline" disabled={isSubmitting}>
              Cancel
            </Button>
          </ResponsiveDialogClose>
          <Button type="submit" form="announcement-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            {isEdit ? 'Save changes' : 'Create announcement'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
