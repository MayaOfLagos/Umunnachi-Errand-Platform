import type { LucideIcon } from 'lucide-react';
import { CheckCircle2, MapPin, Wallet, Gift } from 'lucide-react';

export interface Notification {
  id: string;
  title: string;
  body: string;
  at: string;
  icon: LucideIcon;
  tone: 'orange' | 'emerald' | 'diaspora' | 'ink';
  href?: string;
  unread: boolean;
}

export const notifications: Notification[] = [
  {
    id: 'n1',
    title: 'Runner is arriving',
    body: 'Chukwudi will be at 12 Market Road in ~8 mins.',
    at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    icon: MapPin,
    tone: 'orange',
    href: '/orders/ord_active_1',
    unread: true,
  },
  {
    id: 'n2',
    title: 'Referral credit',
    body: '₦500 added — Amaka Okeke just completed her first errand.',
    at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    icon: Gift,
    tone: 'diaspora',
    href: '/profile',
    unread: true,
  },
  {
    id: 'n3',
    title: 'Wallet topped up',
    body: '₦20,000 successfully added from GTBank.',
    at: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
    icon: Wallet,
    tone: 'emerald',
    href: '/wallet',
    unread: true,
  },
  {
    id: 'n4',
    title: 'Order delivered',
    body: 'Order #E1024 was delivered by Chukwudi. Rate your experience?',
    at: new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString(),
    icon: CheckCircle2,
    tone: 'emerald',
    href: '/orders/ord_past_1',
    unread: false,
  },
];
