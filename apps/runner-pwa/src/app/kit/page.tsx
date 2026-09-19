import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { KitDemo } from './kit-demo';

export const metadata: Metadata = { title: 'Rider kit' };

/**
 * Every export in `03-CONTRACT.md` §6, on one page, with real props.
 *
 * It is how the supervisor reviews the design system in a single pass, and how
 * the other four learn the kit without reading source. It is **development
 * only**: `notFound()` in production keeps it out of the shipped app entirely,
 * so there is no route a rider can wander into and no dead weight in the bundle.
 *
 * It also sits outside the `(runner)` group deliberately — the footer nav is one
 * of the things being demonstrated, so it gets rendered inline as a specimen
 * rather than wrapping the page.
 */
export default function KitPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <KitDemo />;
}
