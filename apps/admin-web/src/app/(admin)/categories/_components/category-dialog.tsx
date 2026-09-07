'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  BookOpenIcon,
  CoffeeIcon,
  FuelIcon,
  GiftIcon,
  PackageCheckIcon,
  PackageIcon,
  PencilLineIcon,
  PillIcon,
  PlusIcon,
  ShirtIcon,
  ShoppingBasketIcon,
  ShoppingCartIcon,
  UtensilsIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import {
  CATEGORY_ICONS,
  VENDOR_CATEGORIES,
  VENDOR_CATEGORY_LABELS,
  type CategoryRow,
} from '@/components/commerce/types';
import { cn } from '@/lib/utils';
import { upsertCategory } from '../_lib/actions';
import { categoryFormSchema, slugify, type CategoryFormValues } from '../_lib/schemas';

const ICON_COMPONENTS: Record<string, LucideIcon> = {
  utensils: UtensilsIcon,
  'shopping-basket': ShoppingBasketIcon,
  pill: PillIcon,
  package: PackageIcon,
  fuel: FuelIcon,
  'package-check': PackageCheckIcon,
  'shopping-cart': ShoppingCartIcon,
  coffee: CoffeeIcon,
  shirt: ShirtIcon,
  wrench: WrenchIcon,
  gift: GiftIcon,
  'book-open': BookOpenIcon,
};

const NONE = '__none__';

export interface CategoryDialogProps {
  category?: CategoryRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function defaultsFor(category: CategoryRow | null | undefined): CategoryFormValues {
  if (!category) {
    return {
      name: '',
      slug: '',
      description: '',
      icon: 'package',
      vendor_category: '',
      is_enabled: true,
    };
  }
  return {
    id: category.id ?? undefined,
    name: category.name ?? '',
    slug: category.slug ?? '',
    description: category.description ?? '',
    icon: category.icon ?? 'package',
    vendor_category: (category.vendor_category ?? '') as CategoryFormValues['vendor_category'],
    is_enabled: category.is_enabled ?? true,
  };
}

export function CategoryDialog({ category, open, onOpenChange }: CategoryDialogProps) {
  const isEdit = Boolean(category);
  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: defaultsFor(category),
  });
  const { register, handleSubmit, watch, setValue, formState, reset } = form;
  const { errors, isSubmitting } = formState;
  const slugTouched = React.useRef(isEdit);

  React.useEffect(() => {
    if (open) {
      reset(defaultsFor(category));
      slugTouched.current = isEdit;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, category?.id]);

  const onNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const name = e.target.value;
    setValue('name', name);
    if (!slugTouched.current) setValue('slug', slugify(name), { shouldValidate: true });
  };

  const onSubmit = handleSubmit(async (values) => {
    const result = await upsertCategory(values);
    if (!result.ok) {
      toast.add({ title: "Couldn't save category", description: result.error, type: 'error' });
      return;
    }
    toast.add({
      title: isEdit ? 'Category updated' : 'Category created',
      description: values.name,
      type: 'success',
    });
    onOpenChange(false);
  });

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-lg">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle className="flex items-center gap-2">
            {isEdit ? <PencilLineIcon className="size-4" /> : <PlusIcon className="size-4" />}
            {isEdit ? 'Edit category' : 'New category'}
          </ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Shows in the customer app’s category rail when enabled.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>

        <ResponsiveDialogBody>
          <form id="category-form" onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={errors.name ? true : undefined}>
                  <FieldLabel htmlFor="category-name">Name</FieldLabel>
                  <Input
                    id="category-name"
                    placeholder="Fresh produce"
                    disabled={isSubmitting}
                    aria-invalid={errors.name ? true : undefined}
                    {...register('name', { onChange: onNameChange })}
                  />
                  <FieldError errors={[errors.name]} />
                </Field>
                <Field data-invalid={errors.slug ? true : undefined}>
                  <FieldLabel htmlFor="category-slug">Slug</FieldLabel>
                  <Input
                    id="category-slug"
                    placeholder="fresh-produce"
                    disabled={isSubmitting}
                    aria-invalid={errors.slug ? true : undefined}
                    {...register('slug', { onChange: () => (slugTouched.current = true) })}
                  />
                  <FieldError errors={[errors.slug]} />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="category-description">Description (optional)</FieldLabel>
                <Textarea
                  id="category-description"
                  rows={2}
                  disabled={isSubmitting}
                  {...register('description')}
                />
                <FieldError errors={[errors.description]} />
              </Field>

              <Field>
                <FieldLabel>Icon</FieldLabel>
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_ICONS.map((name) => {
                    const Icon = ICON_COMPONENTS[name] ?? PackageIcon;
                    const active = watch('icon') === name;
                    return (
                      <button
                        key={name}
                        type="button"
                        disabled={isSubmitting}
                        onClick={() =>
                          setValue('icon', name, { shouldValidate: true, shouldDirty: true })
                        }
                        aria-pressed={active}
                        aria-label={name.replace(/-/g, ' ')}
                        className={cn(
                          'flex size-9 items-center justify-center rounded-md border transition-colors',
                          active
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'hover:bg-muted',
                        )}
                      >
                        <Icon className="size-4" />
                      </button>
                    );
                  })}
                </div>
                <FieldError errors={[errors.icon]} />
              </Field>

              <Field>
                <FieldLabel htmlFor="category-vendor-category">
                  Maps to vendor category (optional)
                </FieldLabel>
                <Select
                  value={watch('vendor_category') || NONE}
                  onValueChange={(v) =>
                    setValue(
                      'vendor_category',
                      v === NONE ? '' : (v as CategoryFormValues['vendor_category']),
                      {
                        shouldDirty: true,
                      },
                    )
                  }
                  disabled={isSubmitting}
                >
                  <SelectTrigger id="category-vendor-category" className="w-full">
                    <SelectValue placeholder="No mapping" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No mapping</SelectItem>
                    {VENDOR_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {VENDOR_CATEGORY_LABELS[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Drives the &ldquo;vendors&rdquo; count on this category and which vendors it
                  groups.
                </FieldDescription>
              </Field>

              <Field orientation="horizontal">
                <FieldLabel htmlFor="category-enabled">Enabled</FieldLabel>
                <Switch
                  id="category-enabled"
                  checked={watch('is_enabled')}
                  disabled={isSubmitting}
                  onCheckedChange={(checked) =>
                    setValue('is_enabled', checked, { shouldDirty: true })
                  }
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
          <Button type="submit" form="category-form" disabled={isSubmitting}>
            {isSubmitting && <Spinner />}
            {isEdit ? 'Save changes' : 'Create category'}
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
