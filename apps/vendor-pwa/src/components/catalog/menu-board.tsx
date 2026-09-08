'use client';

import * as React from 'react';
import Image from 'next/image';
import { PencilIcon, PlusIcon, Trash2Icon, UtensilsCrossedIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ahia/confirm-dialog';
import { Card, CardHeader, CardTitle, Rows } from '@/components/ahia/surface';
import { Money } from '@/components/ahia/display';
import { EmptyState } from '@/components/ahia/states';
import { AvailabilitySwitch } from '@/components/catalog/availability-switch';
import { MenuItemDialog } from '@/components/catalog/menu-item-dialog';
import { mediaUrl } from '@/components/catalog/media';
import { MENU_SECTIONS, MENU_SECTION_LABELS, type MenuRow } from '@/components/catalog/types';
import { deleteMenuItem, setMenuAvailability } from '@/app/(vendor)/menu/_lib/actions';

export interface MenuBoardProps {
  vendorId: string;
  initialItems: MenuRow[];
}

export function MenuBoard({ vendorId, initialItems }: MenuBoardProps) {
  const [items, setItems] = React.useState(initialItems);
  const [addOpen, setAddOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<MenuRow | null>(null);

  React.useEffect(() => setItems(initialItems), [initialItems]);

  const bySection = React.useMemo(() => {
    const groups = new Map<string, MenuRow[]>();
    for (const item of items) {
      const key = item.section ?? 'other';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(item);
    }
    return groups;
  }, [items]);

  if (items.length === 0) {
    return (
      <>
        <EmptyState
          icon={UtensilsCrossedIcon}
          title="No dishes on your menu yet"
          description="Add your first dish so customers can start ordering."
          action={<Button onClick={() => setAddOpen(true)}>Add item</Button>}
        />
        <MenuItemDialog vendorId={vendorId} open={addOpen} onOpenChange={setAddOpen} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex justify-end">
        <Button onClick={() => setAddOpen(true)}>
          <PlusIcon aria-hidden /> Add item
        </Button>
      </div>
      <MenuItemDialog vendorId={vendorId} open={addOpen} onOpenChange={setAddOpen} />
      {editing && (
        <MenuItemDialog
          vendorId={vendorId}
          item={editing}
          open={Boolean(editing)}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      )}

      {MENU_SECTIONS.filter((section) => bySection.has(section)).map((section) => (
        <Card key={section} as="section">
          <CardHeader>
            <div>
              <CardTitle>{MENU_SECTION_LABELS[section]}</CardTitle>
            </div>
          </CardHeader>
          <Rows>
            {bySection.get(section)!.map((item) => (
              <MenuItemRow
                key={item.id}
                item={item}
                onEdit={() => setEditing(item)}
                onDeleted={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
              />
            ))}
          </Rows>
        </Card>
      ))}
    </div>
  );
}

function MenuItemRow({
  item,
  onEdit,
  onDeleted,
}: {
  item: MenuRow;
  onEdit: () => void;
  onDeleted: () => void;
}) {
  const url = mediaUrl(item.image_path, item.image_url);
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="rounded-control bg-surface-2 ring-hairline relative size-14 shrink-0 overflow-hidden ring-1 ring-inset">
          {url ? (
            <Image src={url} alt="" fill sizes="56px" className="object-cover" />
          ) : (
            <div className="text-text-faint grid size-full place-items-center">
              <UtensilsCrossedIcon className="size-5" aria-hidden />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="truncate font-semibold">{item.name}</p>
            {item.is_popular && (
              <Badge variant="secondary" className="text-[10.5px]">
                Popular
              </Badge>
            )}
            {item.is_new && (
              <Badge variant="secondary" className="text-[10.5px]">
                New
              </Badge>
            )}
            {item.is_spicy && (
              <Badge variant="secondary" className="text-[10.5px]">
                Spicy
              </Badge>
            )}
          </div>
          {item.description && (
            <p className="text-text-muted truncate text-[13px]">{item.description}</p>
          )}
        </div>
        <Money kobo={item.price_kobo} className="shrink-0 font-semibold" />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1.5">
        <AvailabilitySwitch
          checked={item.is_available ?? false}
          label={`${item.name} available`}
          onToggle={(available) => setMenuAvailability({ id: item.id!, available })}
        />
        <Button variant="ghost" size="icon" aria-label={`Edit ${item.name}`} onClick={onEdit}>
          <PencilIcon aria-hidden />
        </Button>
        <ConfirmDialog
          trigger={
            <Button variant="ghost" size="icon" aria-label={`Delete ${item.name}`}>
              <Trash2Icon aria-hidden />
            </Button>
          }
          variant="destructive"
          title={`Delete ${item.name}?`}
          description="Customers stop seeing it immediately. Past orders keep their history."
          confirmLabel="Delete item"
          onConfirm={() => deleteMenuItem({ id: item.id! })}
          onSuccess={onDeleted}
          successToast={{ title: 'Item deleted', description: `${item.name} is off the menu.` }}
        />
      </div>
    </div>
  );
}
