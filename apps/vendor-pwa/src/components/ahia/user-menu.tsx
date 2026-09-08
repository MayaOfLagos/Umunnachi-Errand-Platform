'use client';

import * as React from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  ChevronsUpDownIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  Settings2Icon,
  ShieldCheckIcon,
  SunIcon,
  UserRoundIcon,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { useVendorShell } from '@/components/ahia/vendor-provider';
import { formatPhone, initials } from '@/lib/format';
import type { ThemePreference } from '@/lib/preferences';
import { logout, setThemePreference } from '@/lib/shell-actions';
import { cn } from '@/lib/utils';

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
  { value: 'system', label: 'System', icon: MonitorIcon },
];

export interface UserMenuProps {
  /** `bar`: avatar button in the top bar. `footer`: full-width row in the phone drawer. */
  variant?: 'bar' | 'footer';
  className?: string;
}

export function UserMenu({ variant = 'bar', className }: UserMenuProps) {
  const router = useRouter();
  const { user, vendor, mock } = useVendorShell();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);
  const [confirmLogout, setConfirmLogout] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const fallback = initials(user.name);
  const contact = formatPhone(user.phone) !== '—' ? formatPhone(user.phone) : (user.email ?? '');

  const pickTheme = (value: ThemePreference) => {
    setTheme(value);
    if (!mock) void setThemePreference({ theme: value });
  };

  const avatar = (
    <Avatar className={cn('size-9', variant === 'footer' && 'rounded-control size-10')}>
      {vendor.logoUrl && <AvatarImage src={vendor.logoUrl} alt="" className="object-cover" />}
      <AvatarFallback
        className={cn(
          'bg-accent-soft text-accent text-[12px] font-semibold',
          variant === 'footer' && 'rounded-control',
        )}
      >
        {fallback}
      </AvatarFallback>
    </Avatar>
  );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          {variant === 'bar' ? (
            <Button
              variant="ghost"
              size="icon"
              className={cn('rounded-pill hover:bg-accent-soft size-10', className)}
              aria-label="Account menu"
            >
              {avatar}
            </Button>
          ) : (
            <button
              type="button"
              aria-label="Account menu"
              className={cn(
                'rounded-control hover:bg-accent-soft data-open:bg-accent-soft flex w-full items-center gap-3 p-2 text-left transition-colors',
                className,
              )}
            >
              {avatar}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold">{user.name}</span>
                <span className="text-text-muted block truncate text-[12.5px]">
                  {vendor.displayName}
                </span>
              </span>
              <ChevronsUpDownIcon className="text-text-faint size-4" />
            </button>
          )}
        </DropdownMenuTrigger>

        <DropdownMenuContent
          align={variant === 'bar' ? 'end' : 'start'}
          side={variant === 'bar' ? 'bottom' : 'top'}
          sideOffset={8}
          className="w-[min(92vw,280px)] p-1.5"
        >
          <DropdownMenuLabel className="p-0 font-normal">
            <div className="flex items-center gap-3 px-2 py-2">
              {avatar}
              <div className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="text-text truncate text-[14px] font-semibold">{user.name}</span>
                <span className="text-text-muted truncate text-[12.5px]">
                  {contact || vendor.displayName}
                </span>
              </div>
            </div>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuItem asChild>
              <Link href={'/profile' as Route}>
                <UserRoundIcon />
                Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={'/security' as Route}>
                <ShieldCheckIcon />
                Security
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={'/settings' as Route}>
                <Settings2Icon />
                Settings
              </Link>
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />

          <DropdownMenuLabel className="text-text-faint pb-1 text-[11.5px]">
            Theme
          </DropdownMenuLabel>
          <div
            role="group"
            aria-label="Theme"
            className="rounded-control bg-surface-2 mb-1 grid grid-cols-3 gap-1 p-1"
          >
            {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
              const active = mounted && (theme ?? 'system') === value;
              return (
                <DropdownMenuItem
                  key={value}
                  role="menuitemradio"
                  aria-checked={active}
                  onSelect={(e) => {
                    e.preventDefault();
                    pickTheme(value);
                  }}
                  className={cn(
                    'text-text-muted focus:bg-surface h-8 justify-center gap-1.5 rounded-[8px] px-1 text-[12.5px] font-medium',
                    active && 'bg-surface text-text shadow-card focus:bg-surface',
                  )}
                >
                  <Icon className="size-3.5" />
                  {label}
                </DropdownMenuItem>
              );
            })}
          </div>
          <DropdownMenuSeparator />

          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmLogout(true)}>
            <LogOutIcon />
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirmLogout}
        onOpenChange={setConfirmLogout}
        variant="destructive"
        icon={<LogOutIcon />}
        title="Log out?"
        description="You will need a new code to sign in again on this phone."
        confirmLabel="Log out"
        successToast={false}
        onConfirm={async () => {
          if (mock) return;
          const r = await logout();
          if (r.ok) {
            router.replace('/login' as Route);
            router.refresh();
          }
          return r;
        }}
      />
    </>
  );
}
