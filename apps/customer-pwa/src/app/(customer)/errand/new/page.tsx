'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Camera, ChevronLeft, MapPin, Mic, Send, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatNaira } from '@/lib/format';
import { cn } from '@/lib/cn';

const suggestions = [
  { icon: '🛒', label: 'Buy from Oye Market' },
  { icon: '⚡', label: 'Pay NEPA bill' },
  { icon: '📦', label: 'Collect package' },
  { icon: '💊', label: 'Buy medicine' },
  { icon: '⛽', label: 'Buy fuel' },
  { icon: '📞', label: 'Buy airtime' },
];

export default function ErrandPage() {
  const [text, setText] = useState('');
  const [budget, setBudget] = useState('');
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [recording, setRecording] = useState(false);

  const budgetNumber = parseInt(budget.replace(/[^\d]/g, '') || '0', 10);
  const serviceFee = 50000;
  const total = budgetNumber * 100 + serviceFee;

  return (
    <div className="mx-auto max-w-3xl px-5 pb-32 pt-4 md:px-8 md:pt-8">
      <div className="mb-6 flex items-center gap-3">
        <Link
          href="/"
          className="grid h-10 w-10 place-items-center rounded-full bg-white text-ink shadow-soft md:hidden"
          aria-label="Back"
        >
          <ChevronLeft className="h-4 w-4" />
        </Link>
        <div>
          <div className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-diaspora-from to-diaspora-to text-white shadow-soft">
              <Send className="h-4 w-4" />
            </span>
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Zipu m · Custom errand
            </p>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-ink md:text-3xl">
            What do you need?
          </h1>
        </div>
      </div>

      <div className="space-y-5">
        <div className="rounded-xl2 bg-white p-4 shadow-soft">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 500))}
            placeholder="e.g. Buy 2 loaves of Agege bread from Sunrise Bakery + 1 tin of Peak milk from Oye Market. Deliver everything to my house at 12 Market Road."
            rows={5}
            className="w-full resize-none text-[15px] text-ink placeholder:text-ink-faint focus:outline-none"
          />
          <div className="mt-4 flex items-center justify-between border-t border-ink/5 pt-3 text-xs">
            <span className="text-ink-faint">Be specific to help your runner</span>
            <span className="font-semibold text-orange-500">{text.length}/500</span>
          </div>
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Quick suggestions
          </p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() =>
                  setText((prev) => (prev ? `${prev}\n• ${s.label}` : `• ${s.label}`))
                }
                className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-semibold text-ink shadow-soft transition hover:-translate-y-0.5 hover:shadow-pop"
              >
                <span className="text-sm">{s.icon}</span>
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => setAddingPhoto((v) => !v)}
            className={cn(
              'flex items-center justify-center gap-2 rounded-xl2 border-2 border-dashed p-4 text-sm font-semibold transition',
              addingPhoto
                ? 'border-orange-500 bg-orange-50/50 text-orange-600'
                : 'border-ink/10 bg-white text-ink-muted hover:border-orange-400 hover:text-orange-500',
            )}
          >
            <Camera className="h-5 w-5" />
            {addingPhoto ? '1 photo added' : 'Add photo'}
          </button>
          <button
            onClick={() => setRecording((v) => !v)}
            className={cn(
              'flex items-center justify-center gap-2 rounded-xl2 border-2 border-dashed p-4 text-sm font-semibold transition',
              recording
                ? 'border-orange-500 bg-orange-50/50 text-orange-600'
                : 'border-ink/10 bg-white text-ink-muted hover:border-orange-400 hover:text-orange-500',
            )}
          >
            <Mic className={cn('h-5 w-5', recording && 'animate-pulse-soft')} />
            {recording ? 'Recording · 00:04' : 'Voice note'}
          </button>
        </div>

        <div className="rounded-xl2 bg-white p-4 shadow-soft">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            Budget estimate
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-display text-2xl font-bold text-ink-faint">₦</span>
            <input
              value={budget}
              onChange={(e) => setBudget(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="0"
              inputMode="numeric"
              className="min-w-0 flex-1 bg-transparent font-display text-3xl font-bold text-ink placeholder:text-ink-faint focus:outline-none"
            />
          </div>
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-cream-100 px-3 py-2 text-xs text-ink-muted">
            <Sparkles className="h-3.5 w-3.5 text-orange-500" />
            Add ~10% buffer so your runner doesn&apos;t come up short.
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-xl2 bg-white p-4 shadow-soft">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-50 text-orange-500">
            <MapPin className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-bold text-ink">Deliver to</p>
            <p className="truncate text-xs text-ink-muted">
              12 Market Road · Ozzuh
            </p>
          </div>
          <button className="text-sm font-semibold text-orange-500 hover:text-orange-600">
            Change
          </button>
        </div>

        <div className="rounded-xl2 bg-cream-100 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
            You&apos;ll pay
          </p>
          <p className="mt-1 font-display text-3xl font-bold text-ink">
            {formatNaira(total)}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Budget + ₦500 service fee. Runner keeps any change on approval.
          </p>
        </div>
      </div>

      {/* Sticky bottom CTA */}
      <div className="fixed inset-x-0 bottom-16 z-20 mx-auto max-w-lg px-5 md:static md:mt-6 md:max-w-none md:px-0">
        <Button size="lg" className="w-full md:w-auto md:ml-auto md:flex">
          Continue · {formatNaira(total)}
        </Button>
      </div>
    </div>
  );
}
