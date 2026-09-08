'use client';

import * as React from 'react';
import Image from 'next/image';
import { ImagePlusIcon, XIcon } from 'lucide-react';
import { createBrowserClient } from '@errand/api-client/browser';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { toast } from '@/components/ahia/toast';
import {
  MEDIA_ACCEPT,
  MEDIA_BUCKET,
  MEDIA_MAX_BYTES,
  isImageFile,
  mediaUrl,
} from '@/components/catalog/media';
import { cn } from '@/lib/utils';

export interface PhotoUploadProps {
  vendorId: string;
  folder: 'menu' | 'inventory';
  path: string | null;
  onChange: (path: string | null) => void;
  /** Lets the parent form disable Save while a file is mid-upload. */
  onUploadingChange?: (uploading: boolean) => void;
  label?: string;
  className?: string;
}

/**
 * Uploads straight from the browser to `vendor-media/<vendor_id>/<folder>/…` (the owner
 * may only write under their own vendor id — storage policy). Stores the object path, not
 * a URL (Obi, 08-FINDINGS §Uploads); 5 MB / image-only enforced client-side too, with a
 * plain-English message rather than the bucket's raw rejection.
 */
export function PhotoUpload({
  vendorId,
  folder,
  path,
  onChange,
  onUploadingChange,
  label = 'Photo',
  className,
}: PhotoUploadProps) {
  const [uploading, setUploading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const url = mediaUrl(path);

  const setUploadingState = (next: boolean) => {
    setUploading(next);
    onUploadingChange?.(next);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!isImageFile(file)) {
      toast.error('That file is not a photo', {
        description: 'Use a JPEG, PNG, WebP, GIF or SVG image.',
      });
      return;
    }
    if (file.size > MEDIA_MAX_BYTES) {
      toast.error('That photo is too large', { description: 'Photos must be 5 MB or smaller.' });
      return;
    }
    setUploadingState(true);
    try {
      const sb = createBrowserClient();
      const ext =
        file.name
          .split('.')
          .pop()
          ?.toLowerCase()
          .replace(/[^a-z0-9]/g, '') || 'jpg';
      const objectPath = `${vendorId}/${folder}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage
        .from(MEDIA_BUCKET)
        .upload(objectPath, file, { upsert: false, contentType: file.type });
      if (error) throw error;
      onChange(objectPath);
      toast.success('Photo uploaded');
    } catch (e) {
      toast.error('Could not upload the photo', {
        description: e instanceof Error ? e.message : 'Check your connection and try again.',
      });
    } finally {
      setUploadingState(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div className="rounded-control bg-surface-2 ring-hairline relative size-20 shrink-0 overflow-hidden ring-1 ring-inset">
        {url ? (
          <Image src={url} alt="" fill sizes="80px" className="object-cover" />
        ) : (
          <div className="text-text-faint grid size-full place-items-center">
            <ImagePlusIcon className="size-6" aria-hidden />
          </div>
        )}
        {uploading && (
          <div className="bg-canvas/70 absolute inset-0 grid place-items-center">
            <Spinner />
          </div>
        )}
      </div>
      <div className="flex flex-col items-start gap-1.5">
        <input
          ref={inputRef}
          type="file"
          accept={MEDIA_ACCEPT.join(',')}
          className="hidden"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {url ? 'Change photo' : `Add ${label.toLowerCase()}`}
        </Button>
        {url && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-danger-ink h-auto p-0"
            onClick={() => onChange(null)}
            disabled={uploading}
          >
            <XIcon className="size-3.5" aria-hidden /> Remove
          </Button>
        )}
        <p className="text-meta">JPEG, PNG or WebP, up to 5 MB.</p>
      </div>
    </div>
  );
}
