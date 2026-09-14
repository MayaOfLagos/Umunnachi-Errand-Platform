import { PageHeader } from '@/components/ahia/display';
import { Card } from '@/components/ahia/surface';
import { Skeleton } from '@/components/ui/skeleton';
import { SUPPORT_TOPICS } from './_lib/topics';

/** The real page's shape: the contact card, then one closed row per question. */
export default function SupportLoading() {
  return (
    <div className="flex flex-col gap-6 pt-2 md:pt-4" aria-busy>
      <PageHeader
        title="Support"
        description="Talk to Errand, or find the answer here."
        info="Errand support can see your stall, your orders and your payouts, so you do not have to explain the whole history. Anything you send on WhatsApp reaches the same people as the phone line."
      />

      <Card as="section" className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-5 w-28" />
          <Skeleton className="h-4 w-52" />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Skeleton className="h-9 w-full sm:w-44" />
          <Skeleton className="h-9 w-full sm:w-52" />
        </div>
        <Skeleton className="rounded-control h-12 w-full" />
      </Card>

      <section className="flex flex-col gap-3">
        <Skeleton className="h-3.5 w-40" />
        {SUPPORT_TOPICS.map((topic) => (
          <Card key={topic.question} as="article">
            <Skeleton className="h-5 w-3/4" />
          </Card>
        ))}
      </section>
    </div>
  );
}
