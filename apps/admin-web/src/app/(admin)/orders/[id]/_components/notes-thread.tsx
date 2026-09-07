'use client';

/**
 * The order's internal notes, newest last, with the composer right underneath — the way a
 * support thread reads. Notes are `order_events` of type `note_added`, so they also appear
 * on the timeline; this card is where someone actually writes one.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { SendHorizontalIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { RelativeTime } from '@/components/admin/relative-time';
import { addOrderNote } from '@/components/orders/order-actions';
import type { OrderTimelineRow } from '@/components/orders/types';

export interface NotesThreadProps {
  orderId: string;
  orderRef: string | null;
  events: OrderTimelineRow[];
}

interface NoteView {
  id: string;
  body: string;
  author: string;
  at: string | null;
}

/** `note_added` payloads carry either a plain note or a resolved-dispute record. */
function toNote(event: OrderTimelineRow): NoteView | null {
  const payload =
    typeof event.payload === 'object' && event.payload !== null && !Array.isArray(event.payload)
      ? (event.payload as Record<string, unknown>)
      : {};
  const note = typeof payload.note === 'string' ? payload.note.trim() : '';
  const resolution = typeof payload.resolution === 'string' ? payload.resolution.trim() : '';
  const body = note || (resolution ? `Dispute resolved — ${resolution}` : '');
  if (!body) return null;
  return {
    id: event.id ?? `${event.created_at}`,
    body,
    author: event.actor_name ?? 'System',
    at: event.created_at,
  };
}

export function NotesThread({ orderId, orderRef, events }: NotesThreadProps) {
  const router = useRouter();
  const [note, setNote] = React.useState('');
  const [isPending, startTransition] = React.useTransition();

  const notes = events
    .filter((e) => e.type === 'note_added')
    .map(toNote)
    .filter((n): n is NoteView => n !== null);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const body = note.trim();
    if (!body || isPending) return;
    startTransition(async () => {
      const result = await addOrderNote({ order_id: orderId, note: body });
      if (!result.ok) {
        toast.add({ title: 'Note not saved', description: result.error, type: 'error' });
        return;
      }
      setNote('');
      toast.add({
        title: 'Note added',
        description: `Your note is on ${orderRef ? `#${orderRef}` : 'the order'}'s timeline.`,
        type: 'success',
      });
      router.refresh();
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notes</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {notes.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No notes yet. Anything you write here stays internal — customers, vendors and runners
            never see it.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {notes.map((n) => (
              <li key={n.id} className="bg-muted/40 rounded-lg border p-3">
                <div className="mb-1 flex flex-wrap items-baseline gap-x-2 text-xs">
                  <span className="font-medium">{n.author}</span>
                  <RelativeTime value={n.at} className="text-muted-foreground" />
                </div>
                <p className="text-pretty text-sm">{n.body}</p>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={submit} className="flex flex-col gap-2">
          <label htmlFor="order-note" className="sr-only">
            Add a note
          </label>
          <Textarea
            id="order-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note for whoever picks this up next…"
            rows={3}
            maxLength={1000}
            disabled={isPending}
          />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={isPending || note.trim().length === 0}>
              {isPending ? <Spinner /> : <SendHorizontalIcon />}
              Add note
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
