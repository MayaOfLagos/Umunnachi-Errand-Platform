import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { InfoIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ErrorState } from '@/components/admin/error-state';
import { PageHeader } from '@/components/admin/page-header';
import { PageShell } from '@/components/admin/page-shell';
import { CategoriesTable } from './_components/categories-table';
import { NewCategoryButton } from './_components/new-category-button';
import { loadCategories } from './_lib/queries';

export const metadata: Metadata = { title: 'Categories' };

export default async function CategoriesPage() {
  const { rows, error } = await loadCategories();

  return (
    <PageShell crumbs={[{ label: 'Commerce' }, { label: 'Categories' }]}>
      <PageHeader
        title="Categories"
        description="What customers browse by."
        info="These are the groups on the customer home screen. Order decides how they appear, and a category with no vendors is hidden from customers automatically."
        actions={<NewCategoryButton />}
      />

      <Alert>
        <InfoIcon />
        <AlertTitle>Enabling a category here is not the same as launching it</AlertTitle>
        <AlertDescription>
          Fuel and parcels stay hidden from customers until their{' '}
          <code className="font-mono">features.fuel_category</code> /{' '}
          <code className="font-mono">features.parcels_category</code> flags are turned on in{' '}
          <Link href={'/feature-flags' as Route} className="underline underline-offset-2">
            Feature flags
          </Link>
          .
        </AlertDescription>
      </Alert>

      {error ? (
        <ErrorState title="Couldn't load categories" message={error} />
      ) : (
        <CategoriesTable rows={rows} />
      )}
    </PageShell>
  );
}
