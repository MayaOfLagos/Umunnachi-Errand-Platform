'use client';

/**
 * Header controls for /settings: a key search that writes `?q=` (so a search
 * can be linked and screenshotted) and an Export JSON button that downloads the
 * public snapshot — the exact set of keys the customer, runner and vendor apps
 * read — as a fixture file.
 */

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import { DownloadIcon, SearchIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { toast } from '@/components/ui/toast';

export function SettingsSearch({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [value, setValue] = React.useState(initialQuery);
  const [, startTransition] = React.useTransition();
  /** The last text we put in the URL ourselves, so our own echo never overwrites typing. */
  const lastPushed = React.useRef(initialQuery);

  // Adopt a query that came from somewhere else — a Clear search click, a
  // pasted link — but ignore the URL settling on what we just pushed, which
  // would otherwise clobber anything typed during the debounce.
  React.useEffect(() => {
    if (initialQuery === lastPushed.current) return;
    lastPushed.current = initialQuery;
    setValue(initialQuery);
  }, [initialQuery]);

  const push = React.useCallback(
    (next: string) => {
      const trimmed = next.trim();
      const params = new URLSearchParams(searchParams.toString());
      if (trimmed) params.set('q', trimmed);
      else params.delete('q');
      const query = params.toString();
      lastPushed.current = trimmed;
      startTransition(() => {
        // `typedRoutes` cannot know a runtime query string.
        router.replace((query ? `${pathname}?${query}` : pathname) as Route, { scroll: false });
      });
    },
    [pathname, router, searchParams],
  );

  React.useEffect(() => {
    if (value.trim() === lastPushed.current) return;
    const timer = setTimeout(() => push(value), 250);
    return () => clearTimeout(timer);
  }, [value, push]);

  return (
    <InputGroup className="w-full sm:w-64">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Search keys and descriptions"
        aria-label="Search settings"
      />
    </InputGroup>
  );
}

export function ExportSnapshotButton({ snapshot }: { snapshot: Record<string, unknown> }) {
  const count = Object.keys(snapshot).length;

  const download = () => {
    if (count === 0) {
      toast.add({
        title: 'Nothing to export',
        description: 'No key is marked public, so the client snapshot is empty.',
        type: 'warning',
      });
      return;
    }
    const body = JSON.stringify(snapshot, null, 2);
    const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `errand-settings-public-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.add({
      title: 'Snapshot exported',
      description: `${count} public ${count === 1 ? 'key' : 'keys'} — the same set the apps read.`,
      type: 'success',
    });
  };

  return (
    <Button variant="outline" onClick={download}>
      <DownloadIcon />
      Export JSON
    </Button>
  );
}
