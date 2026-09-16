'use client';

/**
 * Showing an owner the document she just uploaded (F14).
 *
 * An owner who cannot check whether her NIN slip came out readable re-uploads it on a
 * prepaid bundle, or calls support, or stops. So an image is drawn inline in the step,
 * and a PDF opens in a tab.
 *
 * Both read a 300-second signed URL from `getKycFileUrl`, fetched here in the browser
 * after the page has rendered: the page itself never carries one, so no cached render
 * can hold a signed URL, and the server action is a POST that nothing caches. The
 * image is a plain `<img>`, not `next/image`, because the image optimiser would fetch
 * the private file server-side and keep a copy of it in its cache. The bucket stays
 * private and the TTL is unchanged.
 */
import * as React from 'react';
import { ImageOffIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ahia/toast';
import { getKycFileUrl } from '@/app/(vendor)/onboarding/_lib/actions';

type PreviewState = { kind: 'loading' } | { kind: 'ready'; url: string } | { kind: 'failed' };

/** The uploaded image, inline. Give it `key={path}` so a replaced file starts over. */
export function KycImagePreview({ path, name }: { path: string; name: string }) {
  const [state, setState] = React.useState<PreviewState>({ kind: 'loading' });

  React.useEffect(() => {
    let cancelled = false;
    void getKycFileUrl({ path }).then((res) => {
      if (cancelled) return;
      setState(res.ok ? { kind: 'ready', url: res.data } : { kind: 'failed' });
    });
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (state.kind === 'loading') {
    return <Skeleton className="rounded-control h-44 w-full" aria-label="Loading preview" />;
  }

  if (state.kind === 'failed') {
    return (
      <div className="rounded-control bg-surface-2 text-text-muted flex items-center gap-3 p-3.5 text-[13px]">
        <ImageOffIcon className="size-4 shrink-0" aria-hidden />
        <p>We could not show this file. If you are not sure it uploaded, choose it again.</p>
      </div>
    );
  }

  return (
    <div className="rounded-control border-hairline bg-surface-2 overflow-hidden border">
      {/* eslint-disable-next-line @next/next/no-img-element -- private signed URL; see the file comment */}
      <img
        src={state.url}
        alt={`The file you uploaded: ${name}`}
        className="mx-auto block max-h-72 w-auto max-w-full object-contain"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setState({ kind: 'failed' })}
      />
    </div>
  );
}

/**
 * Opens a PDF (or any file that cannot be drawn inline) in a new tab.
 *
 * The tab is opened synchronously, inside the tap's user gesture, and pointed at the
 * signed URL once the action resolves: a `window.open` after an `await` has lost the
 * gesture and Chrome and Safari block it silently. `noopener` would make `window.open`
 * return null, so the opener is cut by hand instead. The admin KYC tab
 * (`vendor-kyc-tab.tsx`) and the runner wizard use the same pattern.
 */
export async function openKycFileInTab(path: string): Promise<void> {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  const res = await getKycFileUrl({ path });
  if (!res.ok) {
    tab?.close();
    toast.error('Could not open that file', { description: res.error });
    return;
  }
  if (tab) tab.location.href = res.data;
  else window.open(res.data, '_blank', 'noopener,noreferrer');
}
