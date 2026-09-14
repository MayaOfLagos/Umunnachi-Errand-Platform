'use client';

/**
 * Saved addresses — add, edit, set default, delete.
 *
 * Every one of those four is a drawer. In particular **delete is a drawer, not
 * `window.confirm`**: a browser dialog blocks the page, cannot be styled, and
 * on a phone reads like the site has been hijacked. It is also the one flow
 * here that destroys something, so it is the one that most deserves a sheet the
 * customer can read properly before they tap.
 */

import { useState } from 'react';
import { MapPin, MoreVertical, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Drawer } from '@/components/drawer';
import { AddressForm, type AddressFormValue } from '@/components/address/address-form';
import { toast } from '@/components/ui/toast';
import { addressSubtitle, type SavedAddress, type Village } from '@/lib/addresses';
import {
  addAddress,
  deleteAddress,
  setDefaultAddress,
  updateAddress,
} from '@/app/(customer)/_lib/address-actions';
import { cn } from '@/lib/cn';

interface AddressManagerProps {
  addresses: SavedAddress[];
  villages: Village[];
}

export function AddressManager({ addresses, villages }: AddressManagerProps) {
  const [list, setList] = useState(addresses);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<SavedAddress | null>(null);
  const [acting, setActing] = useState<SavedAddress | null>(null);
  const [deleting, setDeleting] = useState<SavedAddress | null>(null);
  const [busy, setBusy] = useState(false);

  function replaceDefault(saved: SavedAddress, rest: SavedAddress[]): SavedAddress[] {
    const cleared = saved.is_default ? rest.map((a) => ({ ...a, is_default: false })) : rest;
    return [saved, ...cleared].sort(
      (a, b) =>
        Number(b.is_default) - Number(a.is_default) || b.created_at.localeCompare(a.created_at),
    );
  }

  async function handleAdd(value: AddressFormValue) {
    const result = await addAddress({
      label: value.label,
      line1: value.line1,
      line2: value.line2 || undefined,
      lng: value.lng,
      lat: value.lat,
      isDefault: value.isDefault,
    });
    if (!result.ok) return result;
    setList((prev) => replaceDefault(result.data, prev));
    setAdding(false);
    toast.success('Address saved', { description: result.data.label });
    return { ok: true as const };
  }

  async function handleEdit(value: AddressFormValue) {
    if (!editing) return { ok: false, error: 'That address is not there any more.' };
    const result = await updateAddress(editing.id, {
      label: value.label,
      line1: value.line1,
      line2: value.line2,
      lng: value.lng,
      lat: value.lat,
    });
    if (!result.ok) return result;
    setList((prev) =>
      replaceDefault(
        result.data,
        prev.filter((a) => a.id !== result.data.id),
      ),
    );
    setEditing(null);
    toast.success('Address updated', { description: result.data.label });
    return { ok: true as const };
  }

  async function makeDefault(address: SavedAddress) {
    setBusy(true);
    const result = await setDefaultAddress(address.id);
    setBusy(false);
    setActing(null);
    if (!result.ok) {
      toast.error('Could not change your default', { description: result.error });
      return;
    }
    setList((prev) =>
      replaceDefault(
        result.data,
        prev.filter((a) => a.id !== result.data.id),
      ),
    );
    toast.success(`Delivering to ${result.data.label} by default`);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    const result = await deleteAddress(deleting.id);
    setBusy(false);
    if (!result.ok) {
      toast.error('Could not delete that', { description: result.error });
      return;
    }
    const removed = deleting;
    setList((prev) => {
      const rest = prev.filter((a) => a.id !== removed.id);
      // The RPC promotes the newest survivor when the default is deleted, so
      // the list mirrors that rather than showing no default until a reload.
      if (removed.is_default && rest.length > 0) {
        const newest = rest.reduce((a, b) => (a.created_at >= b.created_at ? a : b));
        return rest.map((a) => ({ ...a, is_default: a.id === newest.id }));
      }
      return rest;
    });
    setDeleting(null);
    toast.success('Address deleted', { description: removed.label });
  }

  return (
    <>
      {list.length === 0 ? (
        <div className="border-ink/5 rounded-2xl border bg-white p-8 text-center">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-orange-50 text-orange-600">
            <MapPin className="h-6 w-6" />
          </span>
          <h2 className="font-display text-display-md text-ink mt-4 font-bold">
            No saved addresses yet
          </h2>
          <p className="text-body-sm text-ink-muted mx-auto mt-1.5 max-w-xs">
            Save where you want deliveries brought, and checkout will be one tap.
          </p>
          <Button
            className="mt-5"
            onClick={() => setAdding(true)}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            Add an address
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((a) => (
            <div
              key={a.id}
              className="border-ink/5 flex items-start gap-3 rounded-2xl border bg-white p-4"
            >
              <span
                className={cn(
                  'grid h-11 w-11 shrink-0 place-items-center rounded-xl',
                  a.is_default ? 'bg-orange-500 text-white' : 'bg-orange-50 text-orange-600',
                )}
              >
                <MapPin className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-display-sm text-ink font-semibold">{a.label}</h3>
                  {a.is_default && (
                    <span className="eyebrow rounded-full bg-orange-50 px-2 py-0.5 text-orange-700">
                      Default
                    </span>
                  )}
                </div>
                <p className="text-body-sm text-ink-muted mt-0.5">{a.line1}</p>
                {addressSubtitle(a) && (
                  <p className="text-caption text-ink-muted">{addressSubtitle(a)}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActing(a)}
                aria-label={`Options for ${a.label}`}
                className="text-ink-muted active:bg-cream-100 grid h-11 w-11 shrink-0 place-items-center rounded-full transition"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={() => setAdding(true)}
            className="border-ink/15 text-body-sm flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed font-semibold text-orange-600 transition active:scale-[0.99]"
          >
            <Plus className="h-4 w-4" /> Add another address
          </button>
        </div>
      )}

      {/* Add */}
      <Drawer
        open={adding}
        onOpenChange={setAdding}
        title="Add an address"
        description="A landmark and a point on the map — not a street number"
        fullHeight
      >
        <AddressForm
          villages={villages}
          forceDefault={list.length === 0}
          submitLabel="Save address"
          onSubmit={handleAdd}
          onCancel={() => setAdding(false)}
        />
      </Drawer>

      {/* Edit */}
      <Drawer
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        title="Edit address"
        description="Moving the pin re-checks which village it is in"
        fullHeight
      >
        {editing && (
          <AddressForm
            key={editing.id}
            villages={villages}
            initial={editing}
            forceDefault
            submitLabel="Save changes"
            onSubmit={handleEdit}
            onCancel={() => setEditing(null)}
          />
        )}
      </Drawer>

      {/* Row actions */}
      <Drawer
        open={acting !== null}
        onOpenChange={(open) => !open && setActing(null)}
        title={acting?.label}
        description={acting?.line1}
      >
        <div className="space-y-2">
          {acting && !acting.is_default && (
            <ActionRow
              icon={Star}
              label="Deliver here by default"
              onClick={() => makeDefault(acting)}
              disabled={busy}
            />
          )}
          <ActionRow
            icon={Pencil}
            label="Edit this address"
            onClick={() => {
              setEditing(acting);
              setActing(null);
            }}
            disabled={busy}
          />
          <ActionRow
            icon={Trash2}
            label="Delete this address"
            tone="danger"
            onClick={() => {
              setDeleting(acting);
              setActing(null);
            }}
            disabled={busy}
          />
        </div>
      </Drawer>

      {/* Delete — a drawer, never window.confirm */}
      <Drawer
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this address?"
        description={deleting ? `${deleting.label} · ${deleting.line1}` : undefined}
      >
        <div className="space-y-4 pt-1">
          <p className="text-body-sm text-ink-muted">
            Orders you have already placed keep their own copy of where they were going, so nothing
            you have ordered before is affected.
            {deleting?.is_default && list.length > 1
              ? ' Your next most recent address will become the default.'
              : ''}
          </p>
          <div className="flex gap-3">
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => setDeleting(null)}
              disabled={busy}
            >
              Keep it
            </Button>
            <Button
              className="flex-1 bg-red-500 shadow-none hover:bg-red-600"
              onClick={confirmDelete}
              loading={busy}
            >
              Delete
            </Button>
          </div>
        </div>
      </Drawer>
    </>
  );
}

function ActionRow({
  icon: Icon,
  label,
  onClick,
  tone,
  disabled,
}: {
  icon: typeof Star;
  label: string;
  onClick: () => void;
  tone?: 'danger';
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'border-ink/5 active:bg-cream-100 flex w-full items-center gap-3 rounded-2xl border bg-white p-3.5 text-left transition disabled:opacity-50',
        tone === 'danger' ? 'text-red-600 hover:bg-red-50' : 'text-ink hover:bg-cream-100',
      )}
    >
      <span
        className={cn(
          'grid h-10 w-10 shrink-0 place-items-center rounded-lg',
          tone === 'danger' ? 'bg-red-50 text-red-600' : 'bg-cream-100 text-ink-muted',
        )}
      >
        <Icon className="h-4 w-4" />
      </span>
      <span className="text-body font-semibold">{label}</span>
    </button>
  );
}
