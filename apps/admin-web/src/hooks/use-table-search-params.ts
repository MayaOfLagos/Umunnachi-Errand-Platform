'use client';

import { useCallback, useMemo, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Route } from 'next';
import {
  buildHref,
  clearFiltersPatch,
  parseTableSearchParams,
  type ParseTableSearchParamsOptions,
  type TableParamsPatch,
  type TableSearchParams,
} from '@/lib/table-search-params';

export interface SetParamsOptions {
  /** `router.replace` instead of `push` — use for keystroke-driven changes like search. */
  replace?: boolean;
  /** Scroll to top after navigating (default false: tables keep their place). */
  scroll?: boolean;
}

export interface UseTableSearchParams {
  /** Parsed view of the current URL (client-side parse — the server's is authoritative). */
  params: TableSearchParams;
  searchParams: URLSearchParams;
  pathname: string;
  /** Apply a patch and navigate. Wrapped in a transition; `isPending` reflects it. */
  setParams: (patch: TableParamsPatch, options?: SetParamsOptions) => void;
  /** Clear search and every facet; keeps sort and page size. */
  clearFilters: () => void;
  /** `buildHref` bound to the current pathname + params — for real `<a>` links. */
  hrefFor: (patch: TableParamsPatch) => string;
  isPending: boolean;
}

/**
 * URL state for the DataTable family. Reads with `useSearchParams`, writes through the
 * router inside `startTransition` so the table can show a pending state while the server
 * component re-renders with the new page/sort/filters.
 */
export function useTableSearchParams(
  parseOptions?: ParseTableSearchParamsOptions,
): UseTableSearchParams {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  const params = useMemo(
    () => parseTableSearchParams(searchParams, parseOptions),
    // parseOptions is expected to be static per call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchParams],
  );

  const hrefFor = useCallback(
    (patch: TableParamsPatch) => buildHref(pathname, searchParams, patch),
    [pathname, searchParams],
  );

  const setParams = useCallback(
    (patch: TableParamsPatch, options: SetParamsOptions = {}) => {
      const href = hrefFor(patch) as Route;
      startTransition(() => {
        if (options.replace) router.replace(href, { scroll: options.scroll ?? false });
        else router.push(href, { scroll: options.scroll ?? false });
      });
    },
    [hrefFor, router],
  );

  const clearFilters = useCallback(() => {
    setParams(clearFiltersPatch(params));
  }, [params, setParams]);

  return { params, searchParams, pathname, setParams, clearFilters, hrefFor, isPending };
}
