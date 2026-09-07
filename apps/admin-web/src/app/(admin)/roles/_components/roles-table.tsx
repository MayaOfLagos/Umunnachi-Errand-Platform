'use client';

import * as React from 'react';
import { BadgeCheckIcon, ShieldOffIcon, UserPlusIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { ConfirmDialog } from '@/components/admin/confirm-dialog';
import {
  DataTable,
  DataTableColumnHeader,
  DataTableFacetedFilter,
  DataTableToolbar,
  createAdminColumnHelper,
} from '@/components/admin/data-table';
import { RelativeTime } from '@/components/admin/relative-time';
import { StatusBadge } from '@/components/admin/status-badge';
import { UserChip } from '@/components/admin/user-chip';
import type { UserOption } from '@/components/people/user-combobox';
import { statusOptions } from '@/lib/status';
import type { SortDir } from '@/lib/table-search-params';
import { revokeRole } from '../_lib/actions';
import { APP_ROLE_VALUES } from '../_lib/schemas';
import type { UserRoleRow } from '../_lib/queries';
import { GrantRoleDialog } from './grant-role-dialog';

type AppRole = (typeof APP_ROLE_VALUES)[number];

const ROLE_LABEL = new Map(statusOptions('role', APP_ROLE_VALUES).map((o) => [o.value, o.label]));

const REVOKE_CONSEQUENCE: Record<AppRole, string> = {
  customer: 'They keep signing in, but can no longer place orders as a customer.',
  runner: 'They stop appearing in the runner fleet and can no longer receive delivery offers.',
  vendor_owner: 'They lose access to manage their vendor storefront.',
  admin: 'They immediately lose access to this admin console.',
};

function toUserOption(row: UserRoleRow): UserOption {
  return { value: row.user_id ?? '', name: row.name, phone: row.phone, email: row.email };
}

const col = createAdminColumnHelper<UserRoleRow>();

export interface RolesTableProps {
  rows: UserRoleRow[];
  total: number;
  page: number;
  size: number;
  sort: string | null;
  dir: SortDir;
  userOptions: UserOption[];
  currentUserId: string | null;
}

export function RolesTable({
  rows,
  total,
  page,
  size,
  sort,
  dir,
  userOptions,
  currentUserId,
}: RolesTableProps) {
  const [granting, setGranting] = React.useState<UserOption | null | 'new'>(null);
  const [revoking, setRevoking] = React.useState<{ row: UserRoleRow; role: AppRole } | null>(null);

  const columns = React.useMemo(
    () =>
      col.columns([
        col.accessor('name', {
          id: 'name',
          header: 'Person',
          enableSorting: false,
          cell: ({ row }) => (
            <div className="flex items-center gap-1.5">
              <UserChip
                name={row.original.name}
                phone={row.original.phone}
                email={row.original.email}
              />
              {row.original.user_id === currentUserId && (
                <Badge variant="outline" className="shrink-0 font-normal">
                  You
                </Badge>
              )}
            </div>
          ),
        }),
        col.accessor('roles', {
          id: 'roles',
          header: 'Roles',
          enableSorting: false,
          cell: ({ getValue }) => {
            const roles = getValue() ?? [];
            if (roles.length === 0) {
              return <span className="text-muted-foreground text-xs">No role</span>;
            }
            return (
              <div className="flex flex-wrap gap-1">
                {roles.map((r) => (
                  <StatusBadge key={r} kind="role" value={r} />
                ))}
              </div>
            );
          },
        }),
        col.accessor('joined_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Joined" />,
          cell: ({ getValue }) => <RelativeTime value={getValue()} />,
          meta: { sortDescFirst: true },
        }),
        col.accessor('last_sign_in_at', {
          header: ({ column }) => <DataTableColumnHeader column={column} title="Last sign-in" />,
          cell: ({ getValue }) =>
            getValue() ? (
              <RelativeTime value={getValue()} />
            ) : (
              <span className="text-muted-foreground text-xs">Never</span>
            ),
          meta: { sortDescFirst: true },
        }),
      ]),
    [currentUserId],
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={rows}
        total={total}
        page={page}
        size={size}
        sort={sort}
        dir={dir}
        caption="Roles and access"
        getRowId={(row) => row.user_id ?? ''}
        rowActionsLabel={(row) => `Actions for ${row.name ?? 'this person'}`}
        rowActions={(row) => (
          <>
            <DropdownMenuItem onSelect={() => setGranting(toUserOption(row))}>
              <UserPlusIcon />
              Grant a role…
            </DropdownMenuItem>
            {(row.roles ?? []).map((role) => {
              const selfAdmin = role === 'admin' && row.user_id === currentUserId;
              return (
                <DropdownMenuItem
                  key={role}
                  variant={selfAdmin ? undefined : 'destructive'}
                  disabled={selfAdmin}
                  onSelect={() => !selfAdmin && setRevoking({ row, role })}
                >
                  <ShieldOffIcon />
                  {selfAdmin
                    ? "Can't revoke your own admin"
                    : `Revoke ${(ROLE_LABEL.get(role) ?? role).toLowerCase()}`}
                </DropdownMenuItem>
              );
            })}
          </>
        )}
      >
        <DataTableToolbar
          searchPlaceholder="Search name, phone, email…"
          actions={
            <Button size="sm" onClick={() => setGranting('new')}>
              <UserPlusIcon />
              Grant role
            </Button>
          }
        >
          <DataTableFacetedFilter paramKey="role" title="Role" options={statusOptions('role')} />
        </DataTableToolbar>
      </DataTable>

      <GrantRoleDialog
        open={granting !== null}
        onOpenChange={(open) => !open && setGranting(null)}
        userOptions={userOptions}
        fixedUser={granting === 'new' ? null : granting}
      />

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        variant="destructive"
        icon={<BadgeCheckIcon />}
        title={
          revoking
            ? `Revoke ${(ROLE_LABEL.get(revoking.role) ?? revoking.role).toLowerCase()} from ${revoking.row.name ?? 'this person'}?`
            : 'Revoke role?'
        }
        description={revoking ? REVOKE_CONSEQUENCE[revoking.role] : undefined}
        confirmLabel="Revoke role"
        onConfirm={() =>
          revoking
            ? revokeRole({ user_id: revoking.row.user_id ?? '', role: revoking.role })
            : undefined
        }
        successToast={{
          title: 'Role revoked',
          description: revoking
            ? `${revoking.row.name ?? 'This person'} no longer has ${(ROLE_LABEL.get(revoking.role) ?? revoking.role).toLowerCase()} access.`
            : undefined,
        }}
      />
    </>
  );
}
