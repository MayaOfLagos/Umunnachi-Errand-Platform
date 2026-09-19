'use client';

/**
 * The proof-of-delivery photo. Uploads straight from the browser to
 * `runner-media/<runner_id>/<order_id>/…` (storage policy only lets a rider
 * write under their own id — `20260909000002_runner_delivery.sql`), the same
 * direct-to-storage pattern the vendor app's `PhotoUpload` uses for the same
 * reason: it is a file, not a form field, and a server action would just
 * proxy the bytes through the Next server for nothing.
 *
 * The bucket is private, so the thumbnail needs a signed URL — fetched once,
 * right after upload, for this rider's own eyes only. `runner_confirm_delivery`
 * gets the object *path*, never a URL (Obiora, `08-FINDINGS.md`-style rule
 * carried over from the vendor build).
 *
 * "Show the upload state honestly and never lose a rider's confirmation
 * because a photo failed" (`04-TASKS/Ekene.md`): a failed upload clears back to
 * the empty state with a toast, rather than silently leaving Confirm enabled
 * against a photo that never made it.
 */
import * as React from 'react';
import Image from 'next/image';
import { CameraIcon, RotateCcwIcon } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { toast } from '@/components/oso/toast';
import { cn } from '@/lib/utils';

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

export interface PhotoCaptureProps {
  runnerId: string;
  orderId: string;
  path: string | null;
  onChange: (path: string | null) => void;
  /**
   * `runner.delivery_photo_required`, as `runner_active_delivery` reports it
   * (W3). The line under the tile said "Required before you confirm" whatever
   * the setting was, which is the same lie the confirm button used to tell.
   */
  required?: boolean;
  className?: string;
}

export function PhotoCapture({
  runnerId,
  orderId,
  path,
  onChange,
  required = true,
  className,
}: PhotoCaptureProps) {
  const [uploading, setUploading] = React.useState(false);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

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
      const objectPath = `${runnerId}/${orderId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage
        .from('runner-media')
        .upload(objectPath, file, { upsert: false, contentType: file.type });
      if (error) throw error;

      const { data: signed } = await sb.storage
        .from('runner-media')
        .createSignedUrl(objectPath, 300);

      onChange(objectPath);
      setPreviewUrl(signed?.signedUrl ?? null);
    } catch (e) {
      onChange(null);
      setPreviewUrl(null);
      toast.error('Could not upload the photo', {
        description: e instanceof Error ? e.message : 'Check your connection and try again.',
      });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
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
          'rounded-control border-edge relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-2 border-dashed transition-colors',
          'disabled:pointer-events-none',
          path ? 'border-solid p-0' : 'active:bg-panel-2',
        )}
      >
        {uploading ? (
          <div className="bg-panel-2 animate-shimmer absolute inset-0" />
        ) : path && previewUrl ? (
          <Image
            src={previewUrl}
            alt="Proof of delivery"
            fill
            sizes="360px"
            className="object-cover"
          />
        ) : (
          <span className="text-ink-3 flex flex-col items-center gap-2">
            <CameraIcon className="size-7" strokeWidth={2} aria-hidden />
            <span className="text-[14px] font-semibold">Take the delivery photo</span>
          </span>
        )}

        {path && !uploading && (
          <span className="bg-road/90 text-ink absolute bottom-2 right-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold">
            <RotateCcwIcon className="size-3.5" strokeWidth={2} aria-hidden />
            Retake
          </span>
        )}
      </button>

      <p className="text-meta">
        {uploading
          ? 'Uploading…'
          : path
            ? 'Saved. Tap to retake.'
            : required
              ? 'Required before you confirm.'
              : 'Not required for this delivery.'}
      </p>
    </div>
  );
}
