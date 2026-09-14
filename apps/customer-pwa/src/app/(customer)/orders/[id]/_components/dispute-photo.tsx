'use client';

/**
 * The photo on a dispute — optional, and uploaded before the RPC is called.
 *
 * Straight from the browser to `order-media/disputes/<order_id>/…`, the same
 * direct-to-storage pattern the runner's proof photo uses
 * (`apps/runner-pwa/src/app/(runner)/delivery/_components/photo-capture.tsx`)
 * and for the same reason: it is a file, not a form field, and a server action
 * would only proxy the bytes through the Next server for nothing. The storage
 * policy is what makes it safe — `01-CONTRACT.md` §4 lets an authenticated
 * customer write under `disputes/<order_id>/` only for an order they own, so
 * the path in this component is checked by the database and not by this
 * component.
 *
 * `customer_dispute_order` is given the object PATH, never a URL. The bucket is
 * private, a signed URL expires, and what the admin queue needs in three days
 * is the path it can re-sign.
 *
 * IT IS OPTIONAL, AND FAILING IS NOT FATAL. A customer whose bread arrived
 * crushed on a 3G connection must still be able to say so. A failed upload
 * clears back to the empty state with a toast and leaves the dispute button
 * enabled, rather than holding their complaint hostage to a photo.
 */
import { useRef, useState } from 'react';
import Image from 'next/image';
import { Camera, RotateCcw, X } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { toast } from '@/components/ui/toast';
import { cn } from '@/lib/cn';

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

export function DisputePhoto({
  orderId,
  path,
  onChange,
}: {
  orderId: string;
  path: string | null;
  onChange: (path: string | null) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (!ACCEPT.includes(file.type)) {
      toast.error('That is not a photo', { description: 'Use a JPEG, PNG or WebP image.' });
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error('That photo is too large', { description: 'Photos must be 5 MB or smaller.' });
      return;
    }

    setUploading(true);
    try {
      const sb = createBrowserClient();
      const ext =
        file.name
          .split('.')
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, '') || 'jpg';
      const objectPath = `disputes/${orderId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage
        .from('order-media')
        .upload(objectPath, file, { upsert: false, contentType: file.type });
      if (error) throw error;

      const { data: signed } = await sb.storage
        .from('order-media')
        .createSignedUrl(objectPath, 300);
      onChange(objectPath);
      setPreviewUrl(signed?.signedUrl ?? null);
    } catch (e) {
      onChange(null);
      setPreviewUrl(null);
      toast.error('Could not attach that photo', {
        description:
          e instanceof Error ? e.message : 'You can still send this without one — check your line.',
      });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function clear() {
    onChange(null);
    setPreviewUrl(null);
  }

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <p className="text-body-sm text-ink font-semibold">A photo, if you have one</p>
        <span className="text-caption text-ink-faint">Optional</span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT.join(',')}
        capture="environment"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className={cn(
          'border-ink/10 bg-cream-50 relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border transition',
          path ? 'border-solid p-0' : 'active:bg-cream-100 border-dashed',
          'disabled:pointer-events-none',
        )}
      >
        {uploading ? (
          <span className="text-body-sm text-ink-muted inline-flex items-center gap-2 font-semibold">
            <span className="border-ink-faint h-4 w-4 animate-spin rounded-full border-2 border-t-transparent" />
            Uploading…
          </span>
        ) : path && previewUrl ? (
          <Image src={previewUrl} alt="Your photo" fill sizes="360px" className="object-cover" />
        ) : (
          <span className="text-ink-muted flex flex-col items-center gap-2">
            <Camera className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-body-sm font-semibold">Add a photo</span>
          </span>
        )}

        {path && !uploading && (
          <span className="text-caption text-ink absolute bottom-2 right-2 inline-flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 font-semibold backdrop-blur">
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
            Retake
          </span>
        )}
      </button>

      <p className="text-caption text-ink-faint mt-1.5">
        {path ? (
          <>
            Attached. Tap the picture to swap it, or{' '}
            <button
              type="button"
              onClick={clear}
              className="text-ink-muted inline-flex items-center gap-1 font-semibold underline underline-offset-2"
            >
              <X className="h-3 w-3" strokeWidth={2.5} aria-hidden="true" />
              remove it
            </button>
            .
          </>
        ) : (
          'A picture of what arrived settles most of these in one look.'
        )}
      </p>
    </div>
  );
}
