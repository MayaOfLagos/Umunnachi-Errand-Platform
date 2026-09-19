'use client';

/**
 * "Needs the owner" — the settings that are not really set.
 *
 * Every row here holds a placeholder nobody chose (the demo phone number, the
 * Paystack domain nobody has bought) or is empty when it should not be (the two
 * admin contact addresses). They are not bugs and they are not defaults: they
 * are decisions the product owner still has to make, and the audit's F28, F37
 * and F49 are exactly this list.
 *
 * Computed from the settings rows themselves (`ownerMustSet` in `key-meta.ts`).
 * There is no table of things to do and there should not be one — a row leaves
 * this panel the moment the value stops being a placeholder, with no second
 * place to remember to update.
 */

import Link from 'next/link';
import type { Route } from 'next';
import { ArrowRightIcon, CircleAlertIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@/components/ui/item';
import { ItemGroup } from '@/components/ui/item';
import { RelativeTime } from '@/components/admin/relative-time';
import { GROUP_META, ownerTodosFor } from '@/components/settings/key-meta';
import type { SettingRow } from '@/components/settings/types';

export interface NeedsOwnerCardProps {
  rows: SettingRow[];
}

export function NeedsOwnerCard({ rows }: NeedsOwnerCardProps) {
  const todos = ownerTodosFor(rows);
  if (todos.length === 0) return null;

  const byKey = new Map(rows.map((r) => [r.key, r]));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CircleAlertIcon className="text-muted-foreground size-4 shrink-0" />
          Needs the owner
        </CardTitle>
        <CardDescription>
          {todos.length === 1 ? 'One setting is' : `${todos.length} settings are`} still a
          placeholder, or empty when they should not be. Nothing here is broken — each one is a
          decision only the product owner can make, and until it is made the platform behaves as the
          row says.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup className="gap-2">
          {todos.map((todo) => {
            const row = byKey.get(todo.key);
            return (
              <Item
                key={todo.key}
                variant="outline"
                className="flex-col items-stretch gap-3 sm:flex-row sm:items-center"
              >
                <ItemContent className="min-w-0">
                  <ItemTitle>{todo.label}</ItemTitle>
                  {/* `line-clamp-none`: the Item block clamps a description to
                      two lines, and here the sentence IS the row — it is what
                      the owner has to decide about. */}
                  <ItemDescription className="line-clamp-none text-pretty">
                    {todo.reason}
                    {row?.updated_by_name && (
                      <span className="text-muted-foreground block">
                        Set by {row.updated_by_name} <RelativeTime value={row.updated_at} />
                      </span>
                    )}
                  </ItemDescription>
                  <code className="text-muted-foreground mt-0.5 block truncate font-mono text-[11px]">
                    {todo.key}
                  </code>
                </ItemContent>
                <ItemActions className="shrink-0 self-start sm:self-center">
                  <Button variant="outline" size="sm" asChild>
                    {/* `typedRoutes` cannot know a runtime query string. The anchor
                        is the settings row's own id, and its scroll-mt clears the
                        sticky header. */}
                    <Link href={`/settings?tab=${todo.group}#${todo.key}` as Route}>
                      {GROUP_META[todo.group].label}
                      <ArrowRightIcon />
                    </Link>
                  </Button>
                </ItemActions>
              </Item>
            );
          })}
        </ItemGroup>
      </CardContent>
    </Card>
  );
}
