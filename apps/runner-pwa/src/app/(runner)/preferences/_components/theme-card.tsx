'use client';

import * as React from 'react';
import { useTheme } from 'next-themes';
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react';
import { Card, CardHeader, CardMeta, CardTitle } from '@/components/oso/surface';
import { toast } from '@/components/oso/toast';
import { cn } from '@/lib/utils';
import type { ThemePreference } from '@/components/oso/theme-provider';
import { setThemePreference } from '@/app/(runner)/preferences/_lib/actions';

const OPTIONS: { value: ThemePreference; label: string; icon: typeof SunIcon }[] = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
  { value: 'system', label: 'System', icon: MonitorIcon },
];

/**
 * The one preference this screen offers. Selection uses `--ink`, not
 * `--signal` — amber is rationed to the online state, the primary action and
 * the active nav tab (`01-DESIGN.md` §4), and a theme picker is none of those.
 */
export function ThemeCard({ initialTheme }: { initialTheme: ThemePreference }) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  const [pending, startTransition] = React.useTransition();

  React.useEffect(() => setMounted(true), []);
  const current = (mounted ? (theme as ThemePreference | undefined) : undefined) ?? initialTheme;

  function pick(value: ThemePreference) {
    setTheme(value);
    startTransition(async () => {
      const res = await setThemePreference({ theme: value });
      if (!res.ok) {
        toast.error('Could not save your theme', { description: res.error });
      }
    });
  }

  return (
    <Card as="section" className="flex flex-col gap-4">
      <CardHeader>
        <div>
          <CardTitle>Theme</CardTitle>
          <CardMeta>Never locked — pick whatever is easiest on your eyes right now</CardMeta>
        </div>
      </CardHeader>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Theme">
        {OPTIONS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={current === value}
            onClick={() => pick(value)}
            disabled={pending}
            className={cn(
              'rounded-control flex flex-col items-center gap-1.5 border py-3.5 text-[13px] font-semibold transition-colors disabled:opacity-60',
              current === value
                ? 'border-ink bg-panel-2 text-ink'
                : 'border-edge text-ink-2 hover:bg-panel-2',
            )}
          >
            <Icon className="size-[18px]" strokeWidth={2} aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </Card>
  );
}
