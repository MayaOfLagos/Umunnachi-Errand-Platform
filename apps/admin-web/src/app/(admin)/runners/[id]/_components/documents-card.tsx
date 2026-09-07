import { BadgeCheckIcon, BanknoteIcon, CreditCardIcon, IdCardIcon } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item';
import { RelativeTime } from '@/components/admin/relative-time';
import type { RunnerDocuments } from '../_lib/queries';

export interface DocumentsCardProps {
  documents: RunnerDocuments | null;
}

/**
 * Placeholder cards only — there is no upload flow or storage bucket yet, so this
 * shows honest "not uploaded"/"not provided" states rather than inventing one.
 * Bank details are pre-masked in the query layer; only the last 4 digits ever
 * reach this component.
 */
export function DocumentsCard({ documents }: DocumentsCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Documents</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Item variant="outline">
          <ItemMedia variant="icon">
            <IdCardIcon />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Driver&apos;s licence</ItemTitle>
            <ItemDescription>
              {documents?.licensePhotoUrl ? 'On file' : 'Not uploaded yet'}
            </ItemDescription>
          </ItemContent>
          {documents?.verifiedAt && (
            <BadgeCheckIcon className="text-emerald-600 dark:text-emerald-400" aria-hidden />
          )}
        </Item>

        <Item variant="outline">
          <ItemMedia variant="icon">
            <CreditCardIcon />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Vehicle photo</ItemTitle>
            <ItemDescription>
              {documents?.vehiclePhotoUrl ? 'On file' : 'Not uploaded yet'}
            </ItemDescription>
          </ItemContent>
        </Item>

        <Item variant="outline">
          <ItemMedia variant="icon">
            <BanknoteIcon />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>Bank details</ItemTitle>
            <ItemDescription>
              {documents?.bankName ? (
                <>
                  {documents.bankName}
                  {documents.bankAccountLast4 && <> · ···· {documents.bankAccountLast4}</>}
                  {documents.bankAccountName && <> · {documents.bankAccountName}</>}
                </>
              ) : (
                'Not provided yet'
              )}
            </ItemDescription>
          </ItemContent>
        </Item>

        {documents?.verifiedAt && (
          <p className="text-muted-foreground mt-1 text-xs">
            Verified <RelativeTime value={documents.verifiedAt} />
          </p>
        )}
      </CardContent>
    </Card>
  );
}
