'use client';

/**
 * The address form — the body of a drawer, never a page of its own.
 *
 * Designed for Umunnachi, which is a village cluster and not a street grid.
 * Nobody here has a house number, so the form does not ask for one: it asks
 * which village, then for the landmark a rider will actually navigate by
 * ("behind the primary school"), then for the point.
 *
 * **The point is the part that matters.** `orders.dropoff_location` is what
 * dispatch measures a runner against and what `quote_order_pricing` measures
 * the distance from; the text lines are for the rider's eyes only. An address
 * saved without a usable point still produces a delivery fee, for a place
 * nobody can find — which is worse than having no address at all. So there are
 * exactly two ways to get one and no way past them:
 *
 *   1. the phone's GPS, which is precise, and
 *   2. the centre of the village the customer picked, which is not precise but
 *      is always inside the service area and always produces an honest price.
 *
 * The form says plainly which of the two it is holding, because a customer who
 * is relying on their landmark deserves to know that is what is happening.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { Crosshair, Loader2, MapPin, Target, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { metresBetween, type SavedAddress, type Village } from '@/lib/addresses';
import { formatDistance } from '@/lib/format';
import { cn } from '@/lib/cn';

const QUICK_LABELS = ['Home', 'Work', "Mama's compound", 'Church'];

export interface AddressFormValue {
  label: string;
  line1: string;
  line2: string;
  lng: number;
  lat: number;
  isDefault: boolean;
}

interface AddressFormProps {
  villages: Village[];
  /** Editing an existing address, or undefined to add a new one. */
  initial?: SavedAddress;
  /** True when this will be the customer's first address (so it must be default). */
  forceDefault?: boolean;
  submitLabel: string;
  onSubmit: (value: AddressFormValue) => Promise<{ ok: boolean; error?: string }>;
  onCancel: () => void;
}

type PinSource = 'gps' | 'village' | 'existing';

export function AddressForm({
  villages,
  initial,
  forceDefault,
  submitLabel,
  onSubmit,
  onCancel,
}: AddressFormProps) {
  const [label, setLabel] = useState(initial?.label ?? 'Home');
  const [line1, setLine1] = useState(initial?.line1 ?? '');
  const [line2, setLine2] = useState(initial?.line2 ?? '');
  const [isDefault, setIsDefault] = useState(initial?.is_default ?? false);

  // Deliberately not pre-selected. Alphabetical order would put Mgbuke under
  // the thumb, and the button right below it says "use the centre of Mgbuke" —
  // one careless tap and the address is pinned in a village the customer has
  // never been to, which still produces a delivery fee for a place no rider can
  // find. An unanswered question is safer than a wrong answer that looks
  // answered.
  const [villageId, setVillageId] = useState<string>(initial?.village_id ?? '');
  const [pin, setPin] = useState<{ lng: number; lat: number } | null>(
    initial ? { lng: initial.lng, lat: initial.lat } : null,
  );
  const [pinSource, setPinSource] = useState<PinSource | null>(initial ? 'existing' : null);
  const [accuracy, setAccuracy] = useState<number | null>(null);

  const [locating, setLocating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locationNote, setLocationNote] = useState<string | null>(null);

  const village = useMemo(() => villages.find((v) => v.id === villageId), [villages, villageId]);
  // Re-armed on mount, not just cleared on unmount. React's strict mode mounts,
  // unmounts and mounts again, so a ref that is only ever set to false in the
  // cleanup is false for the whole life of the form afterwards — and every
  // callback below is guarded by it. The symptom was the location button
  // sticking on "Finding you…" for ever and a failed save showing no error at
  // all. `lib/cart-pricing.ts` and `lib/use-addresses.ts` already do it this way.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  // How far the pin sits from the village the customer picked. Shown because a
  // GPS fix half a kilometre from the village they named is worth noticing
  // before the rider does.
  const driftM = pin && village ? metresBetween(pin, village) : null;

  function chooseVillage(id: string) {
    setVillageId(id);
    setError(null);
    // Re-anchoring on a village centre replaces a village-centre pin, but never
    // a GPS fix — losing a precise point because someone corrected the village
    // label would be the wrong trade.
    if (pinSource !== 'gps') {
      const v = villages.find((x) => x.id === id);
      if (v) {
        setPin({ lng: v.lng, lat: v.lat });
        setPinSource('village');
        setAccuracy(null);
        setLocationNote(null);
      }
    }
  }

  function useVillageCentre() {
    if (!village) return;
    setPin({ lng: village.lng, lat: village.lat });
    setPinSource('village');
    setAccuracy(null);
    setLocationNote(null);
    setError(null);
  }

  function useCurrentLocation() {
    setError(null);
    setLocationNote(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationNote('This phone cannot share its location. Pick the village instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!alive.current) return;
        setLocating(false);
        setPin({ lng: position.coords.longitude, lat: position.coords.latitude });
        setPinSource('gps');
        setAccuracy(
          Number.isFinite(position.coords.accuracy) ? Math.round(position.coords.accuracy) : null,
        );
      },
      (err) => {
        if (!alive.current) return;
        setLocating(false);
        // Never a browser dialog, and never a raw GeolocationPositionError.
        setLocationNote(
          err.code === err.PERMISSION_DENIED
            ? 'Location is turned off for this site. Pick your village above instead — a rider will find you by your landmark.'
            : 'Could not get a location fix. Pick your village above instead.',
        );
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }

  async function submit() {
    setError(null);
    if (!label.trim()) {
      setError('Give the address a name, like Home or Mama’s compound.');
      return;
    }
    if (line1.trim().length < 3) {
      setError('Describe the place a rider will look for — "behind the primary school".');
      return;
    }
    if (!pin) {
      setError('Errand needs to know where this is. Use your location, or pick the village.');
      return;
    }
    setSaving(true);
    const result = await onSubmit({
      label: label.trim(),
      line1: line1.trim(),
      line2: line2.trim(),
      lng: pin.lng,
      lat: pin.lat,
      isDefault: isDefault || Boolean(forceDefault),
    });
    if (!alive.current) return;
    setSaving(false);
    if (!result.ok) setError(result.error ?? 'That did not save. Try again in a moment.');
  }

  return (
    <div className="space-y-5 pb-2">
      {/* 1 · what to call it */}
      <section>
        <Label>What should we call it?</Label>
        <div className="mt-2 flex flex-wrap gap-2">
          {QUICK_LABELS.map((l) => (
            <Chip key={l} active={label === l} onClick={() => setLabel(l)}>
              {l}
            </Chip>
          ))}
        </div>
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Home"
          maxLength={40}
          aria-label="Address name"
          className="mt-2"
        />
      </section>

      {/* 2 · which village */}
      <section>
        <Label>Which village?</Label>
        <div className="mt-2 flex flex-wrap gap-2">
          {villages.map((v) => (
            <Chip key={v.id} active={villageId === v.id} onClick={() => chooseVillage(v.id)}>
              {v.name}
            </Chip>
          ))}
        </div>
        {villages.length === 0 && (
          <p className="text-body-sm text-ink-muted mt-2">
            No villages are set up yet. Use your current location instead.
          </p>
        )}
      </section>

      {/* 3 · the landmark */}
      <section>
        <Label>What will the rider look for?</Label>
        <Input
          value={line1}
          onChange={(e) => setLine1(e.target.value)}
          placeholder="Behind the primary school"
          maxLength={120}
          aria-label="Landmark"
          className="mt-2"
        />
        <Input
          value={line2}
          onChange={(e) => setLine2(e.target.value)}
          placeholder="Extra directions (optional)"
          maxLength={120}
          aria-label="Extra directions"
          className="mt-2"
        />
      </section>

      {/* 4 · the point */}
      <section>
        <Label>Where is it on the map?</Label>
        <p className="text-body-sm text-ink-muted mt-1">
          This is what tells Errand how far the rider is coming, so it sets your delivery fee.
        </p>

        <button
          type="button"
          onClick={useCurrentLocation}
          disabled={locating}
          className={cn(
            'mt-3 flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition',
            pinSource === 'gps' ? 'border-orange-500 bg-orange-50' : 'border-ink/10 bg-white',
          )}
        >
          <span
            className={cn(
              'grid h-10 w-10 shrink-0 place-items-center rounded-lg',
              pinSource === 'gps' ? 'bg-orange-500 text-white' : 'bg-cream-100 text-ink-muted',
            )}
          >
            {locating ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Crosshair className="h-4 w-4" />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-body text-ink block font-semibold">
              {locating ? 'Finding you…' : 'Use my current location'}
            </span>
            <span className="text-caption text-ink-muted block">
              {pinSource === 'gps'
                ? accuracy
                  ? `Pinned to about ${formatDistance(accuracy)}`
                  : 'Pinned from your phone'
                : 'Most accurate — stand where the rider should come'}
            </span>
          </span>
        </button>

        <button
          type="button"
          onClick={useVillageCentre}
          disabled={!village}
          className={cn(
            'mt-2 flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition disabled:opacity-50',
            pinSource === 'village' ? 'border-orange-500 bg-orange-50' : 'border-ink/10 bg-white',
          )}
        >
          <span
            className={cn(
              'grid h-10 w-10 shrink-0 place-items-center rounded-lg',
              pinSource === 'village' ? 'bg-orange-500 text-white' : 'bg-cream-100 text-ink-muted',
            )}
          >
            <Target className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="text-body text-ink block font-semibold">
              {village ? `Use the centre of ${village.name}` : 'Use the centre of your village'}
            </span>
            <span className="text-caption text-ink-muted block">
              {village
                ? 'The rider finds you by your landmark from there'
                : 'Pick a village above to use this'}
            </span>
          </span>
        </button>

        {locationNote && (
          <p className="text-body-sm mt-2 flex items-start gap-2 rounded-2xl bg-orange-50 p-3 text-orange-800">
            <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>{locationNote}</span>
          </p>
        )}

        {pin && (
          <div className="bg-cream-100 mt-3 flex items-start gap-2.5 rounded-2xl p-3">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
            <div className="text-caption text-ink-muted min-w-0">
              <p className="text-ink font-semibold">
                {pinSource === 'gps'
                  ? 'Pinned from your phone'
                  : pinSource === 'village'
                    ? `Pinned to ${village?.name ?? 'the village'}`
                    : 'Pinned where you saved it'}
              </p>
              <p className="mt-0.5 tabular-nums">
                {pin.lat.toFixed(5)}, {pin.lng.toFixed(5)}
                {driftM !== null && village ? (
                  <>
                    {' '}
                    · {formatDistance(driftM)} from {village.name}
                  </>
                ) : null}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 5 · default */}
      {!forceDefault && (
        <label className="border-ink/5 flex items-center gap-3 rounded-2xl border bg-white p-3.5">
          <input
            type="checkbox"
            checked={isDefault}
            onChange={(e) => setIsDefault(e.target.checked)}
            className="h-5 w-5 shrink-0 accent-orange-500"
          />
          <span className="text-body text-ink font-semibold">Deliver here by default</span>
        </label>
      )}
      {forceDefault && (
        <p className="text-body-sm text-ink-muted">
          This is your first address, so Errand will deliver here by default.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="text-body-sm flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-red-700"
        >
          <TriangleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      <div className="flex gap-3 pt-1">
        <Button variant="outline" className="flex-1" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button className="flex-1" onClick={submit} loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <span className="eyebrow text-ink-muted">{children}</span>;
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'text-body-sm inline-flex h-10 items-center rounded-full border px-3.5 font-semibold transition active:scale-95',
        active
          ? 'border-orange-500 bg-orange-500 text-white'
          : 'border-ink/10 text-ink-soft bg-white',
      )}
    >
      {children}
    </button>
  );
}
