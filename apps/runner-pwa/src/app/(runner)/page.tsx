import { ZapIcon } from 'lucide-react';
import { PageHeader } from '@/components/oso/page-header';
import { EmptyState } from '@/components/oso/states';

/**
 * PLACEHOLDER — @Ekene owns this route (Today, per `02-GUIDELINES.md` §2).
 *
 * It exists only so the shell has something to render while the kit is being
 * built. Replace the whole file; nothing here is meant to survive.
 */
export default function TodayPage() {
  return (
    <>
      <PageHeader
        title="Today"
        description="The online control, today's earnings and the live job."
      />
      <EmptyState
        icon={ZapIcon}
        title="Today is not built yet"
        description="Ekene owns this screen. The Ọsọ kit it will be built from is in components/oso."
      />
    </>
  );
}
