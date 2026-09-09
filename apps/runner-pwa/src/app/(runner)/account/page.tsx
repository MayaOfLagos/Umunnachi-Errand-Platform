import { CircleUserIcon } from 'lucide-react';
import { PageHeader } from '@/components/oso/page-header';
import { EmptyState } from '@/components/oso/states';

/**
 * PLACEHOLDER — @Ngozika owns this route (`02-GUIDELINES.md` §2).
 *
 * It exists because `typedRoutes` is on: the footer nav cannot type a link to a
 * route that has no page, so the four tabs need four files before the shell
 * compiles. Overwrite the whole thing — there is nothing here to preserve, and
 * "theirs" is always the right side of a conflict on this file.
 */
export default function AccountPage() {
  return (
    <>
      <PageHeader
        title="Account"
        description="Your profile, vehicle, documents and app settings."
      />
      <EmptyState
        icon={CircleUserIcon}
        title="Account is not built yet"
        description="@Ngozika owns this screen. The Ọsọ kit it will be built from is in components/oso."
      />
    </>
  );
}
