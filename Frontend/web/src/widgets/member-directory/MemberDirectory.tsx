import { emailToLoginId } from '@books/shared';
import type { CaFirmMember, Invitation, Member } from '@books/shared';
import type { ColumnDef } from '@tanstack/react-table';
import { HelpCircle, Plus } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  InvitationStatusBadge,
  MemberAvatar,
  MemberStatusBadge,
  RoleChips,
  useInvitations,
  useMembers,
} from '../../entities/member/index.js';
import { ChangeMemberRolesDialog } from '../../features/change-member-roles/index.js';
import { DeactivateMemberDialog } from '../../features/deactivate-member/index.js';
import { InviteMemberDialog } from '../../features/invite-member/index.js';
import { InvitationActions } from '../../features/manage-invitation/index.js';
import { ReactivateMemberDialog } from '../../features/reactivate-member/index.js';
import type { UsersScope } from '../../shared/api/users.js';
import { useListQueryParams } from '../../shared/hooks/useListQueryParams.js';
import { usePermission } from '../../shared/hooks/usePermission.js';
import { useUsersTranslation } from '../../shared/i18n/index.js';
import type { UsersT } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import {
  ApiErrorState,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FadeIn,
  Pagination,
  SearchInput,
  SectionCard,
  Select,
  StatusChip,
  rowChangedClass,
  rowSettledClass,
} from '../../shared/ui/index.js';

export interface MemberDirectoryProps {
  scope: UsersScope;
  /** The company or firm name, used in the deactivate wording. */
  scopeName: string;
}

type MemberRow = Member & Partial<Pick<CaFirmMember, 'firmWide'>>;

const MEMBER_STATUSES = ['active', 'deactivated', 'all'] as const;
const INVITATION_STATUSES = ['pending', 'accepted', 'revoked', 'all'] as const;

function pickOf<T extends string>(raw: string | undefined, allowed: readonly T[], fallback: T): T {
  return allowed.find((value) => value === raw) ?? fallback;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

function buildMemberColumns(t: UsersT, scope: UsersScope): ColumnDef<MemberRow, unknown>[] {
  return [
    {
      id: 'name',
      header: t('users:members.column.name'),
      accessorFn: (row) => row.fullName,
      cell: ({ row }) => (
        <span className="flex items-center gap-3">
          <MemberAvatar name={row.original.fullName} />
          <span className="flex min-w-0 flex-col">
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-text">{row.original.fullName}</span>
              {row.original.isSelf ? <StatusChip tone="info" dot={false}>{t('users:members.you')}</StatusChip> : null}
              {scope.kind === 'ca_firm' && row.original.firmWide ? <StatusChip tone="neutral" dot={false}>{t('users:members.firmWide')}</StatusChip> : null}
            </span>
            <span className="break-all text-xs text-text-muted">{emailToLoginId(row.original.email)}</span>
            {row.original.phone ? <span className="text-xs text-text-muted">{row.original.phone}</span> : null}
          </span>
        </span>
      ),
      meta: { mobile: 'title' },
    },
    {
      id: 'roles',
      header: t('users:members.column.roles'),
      accessorFn: (row) => row.roles.map((role) => role.name).join(', '),
      cell: ({ row }) => <RoleChips names={row.original.roles.map((role) => role.name)} />,
      meta: { mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('users:members.column.status'),
      accessorFn: (row) => row.memberStatus,
      cell: ({ row }) => <MemberStatusBadge status={row.original.memberStatus} />,
      meta: { mobile: 'detail' },
    },
  ];
}

function buildInvitationColumns(t: UsersT, scope: UsersScope): ColumnDef<Invitation, unknown>[] {
  return [
    {
      id: 'email',
      header: t('users:invitations.column.email'),
      accessorFn: (row) => row.email,
      cell: ({ row }) => (
        <span className="flex min-w-0 flex-col">
          <span className="break-all font-medium text-text">{row.original.email}</span>
          <span className="text-xs text-text-muted">{row.original.fullName}</span>
        </span>
      ),
      meta: { mobile: 'title' },
    },
    {
      id: 'roles',
      header: t('users:invitations.column.roles'),
      accessorFn: (row) => row.roles.map((role) => role.name).join(', '),
      cell: ({ row }) => <RoleChips names={row.original.roles.map((role) => role.name)} />,
      meta: { mobile: 'detail' },
    },
    {
      id: 'status',
      header: t('users:invitations.column.status'),
      accessorFn: (row) => row.status,
      cell: ({ row }) => <InvitationStatusBadge status={row.original.status} />,
      meta: { mobile: 'detail' },
    },
    {
      id: 'sent',
      header: t('users:invitations.column.sent'),
      accessorFn: (row) => row.lastSentAt,
      cell: ({ row }) => (
        <span className="flex flex-col text-xs text-text-muted">
          <span>{t('users:invitations.sent', { count: row.original.sendCount, date: formatDate(row.original.lastSentAt) })}</span>
          <span>
            {t('users:invitations.column.expires')}: <span className="tabular-nums">{formatDate(row.original.expiresAt)}</span>
          </span>
        </span>
      ),
      meta: { mobile: 'detail' },
    },
    {
      id: 'actions',
      header: t('users:invitations.column.actions'),
      accessorFn: () => '',
      cell: ({ row }) => <InvitationActions scope={scope} invitation={row.original} />,
      meta: { mobile: 'detail' },
    },
  ];
}

function ShortcutsSheet({ open, onOpenChange, canInvite }: { open: boolean; onOpenChange: (open: boolean) => void; canInvite: boolean }) {
  const { t } = useUsersTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('users:shortcuts.title')}</DialogTitle>
          <DialogDescription>{t('users:shortcuts.description')}</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt><kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-xs">{t('users:shortcuts.key.search')}</kbd></dt>
          <dd>{t('users:shortcuts.search')}</dd>
          {canInvite ? (
            <>
              <dt><kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-xs">{t('users:shortcuts.key.invite')}</kbd></dt>
              <dd>{t('users:shortcuts.invite')}</dd>
            </>
          ) : null}
          <dt><kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-xs">{t('users:shortcuts.key.help')}</kbd></dt>
          <dd>{t('users:shortcuts.help')}</dd>
        </dl>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One widget, two scopes (T-0705 D1): Members and Invitations for a company or a CA firm, the same
 * API shape on both. Every action is gated by its key, and the server decides regardless (D2).
 */
export function MemberDirectory({ scope, scopeName }: MemberDirectoryProps) {
  const { t } = useUsersTranslation();
  const canInvite = usePermission('users.create');
  const canEdit = usePermission('users.edit');
  const params = useListQueryParams({ allowedSortKeys: [], filterKeys: ['status'], defaultPageSize: 25 });
  const memberStatus = pickOf(params.filters.status, MEMBER_STATUSES, 'active');
  // T-4016 D4: invitations are their own card below the members, with their own status filter and paging.
  const [invitationStatus, setInvitationStatus] = useState<(typeof INVITATION_STATUSES)[number]>('pending');
  const [invitationPage, setInvitationPage] = useState(1);
  const [invitationPageSize, setInvitationPageSize] = useState(10);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [dialog, setDialog] = useState<{ kind: 'roles' | 'deactivate' | 'reactivate'; member: MemberRow } | null>(null);
  const [flash, setFlash] = useState<{ id: string; state: 'changed' | 'settled' } | null>(null);
  const flashTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  useEffect(
    () => () => {
      for (const timer of flashTimers.current) clearTimeout(timer);
    },
    [],
  );
  const markChanged = useCallback((id: string) => {
    for (const timer of flashTimers.current) clearTimeout(timer);
    setFlash({ id, state: 'changed' });
    flashTimers.current = [setTimeout(() => setFlash({ id, state: 'settled' }), 60), setTimeout(() => setFlash(null), 3000)];
  }, []);

  const search = params.search ? { search: params.search } : {};
  const members = useMembers(scope, { page: params.page, pageSize: params.pageSize, ...search, status: memberStatus }, true);
  const invitations = useInvitations(scope, { page: invitationPage, pageSize: invitationPageSize, ...search, status: invitationStatus }, true);

  const memberColumns = useMemo(() => {
    const base = buildMemberColumns(t, scope);
    if (!canEdit) return base;
    return [
      ...base,
      {
        id: 'actions',
        header: t('users:members.column.actions'),
        accessorFn: () => '',
        cell: ({ row }) => (
          <span className="flex flex-wrap gap-2">
            {row.original.memberStatus === 'active' ? (
              <>
                <Button type="button" size="sm" variant="secondary" onClick={() => setDialog({ kind: 'roles', member: row.original })}>
                  {t('users:members.action.roles')}
                </Button>
                {row.original.isSelf ? null : (
                  <Button type="button" size="sm" variant="outline" onClick={() => setDialog({ kind: 'deactivate', member: row.original })}>
                    {t('users:members.action.deactivate')}
                  </Button>
                )}
              </>
            ) : (
              <Button type="button" size="sm" variant="secondary" onClick={() => setDialog({ kind: 'reactivate', member: row.original })}>
                {t('users:members.action.reactivate')}
              </Button>
            )}
          </span>
        ),
        meta: { mobile: 'detail' },
      } satisfies ColumnDef<MemberRow, unknown>,
    ];
  }, [t, scope, canEdit]);
  const invitationColumns = useMemo(() => buildInvitationColumns(t, scope), [t, scope]);

  // Keyboard: "/" search, "i" invite, "?" help (Q-UI-06 A). Never while typing, never with a modifier.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (event.key === '/') {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === 'i' && canInvite) {
        event.preventDefault();
        setInviteOpen(true);
      } else if (event.key === '?') {
        event.preventDefault();
        setHelpOpen(true);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canInvite]);

  const memberStatusOptions = MEMBER_STATUSES.map((value) => ({ value, label: t(`users:members.status.${value}`) }));
  const invitationStatusOptions = INVITATION_STATUSES.map((value) => ({ value, label: t(`users:invitations.status.${value}`) }));

  const inviteButton = canInvite ? (
    <Button type="button" onClick={() => setInviteOpen(true)}>
      <Plus aria-hidden="true" className="h-4 w-4" />
      {t('users:invite.open')}
    </Button>
  ) : null;

  const hasFilters = params.search !== '' || memberStatus !== 'active';
  const hasInvitationFilters = params.search !== '' || invitationStatus !== 'pending';
  const closeDialog = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title={t('users:tabs.members')}
        description={members.data ? t('users:members.count', { count: members.data.total }) : undefined}
        bodyClassName="flex flex-col gap-4 p-4"
        actions={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setHelpOpen(true)} aria-label={t('users:shortcuts.open')}>
              <HelpCircle aria-hidden="true" className="h-4 w-4" />
            </Button>
            {inviteButton}
          </>
        }
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchInput
            ref={searchRef}
            value={params.searchInput}
            onChange={params.setSearchInput}
            placeholder={t('users:search.placeholder')}
            aria-label={t('users:search.label')}
            className="w-full sm:w-80"
          />
          <Select
            aria-label={t('users:filter.status')}
            className="w-full sm:w-48"
            options={memberStatusOptions}
            value={memberStatus}
            onValueChange={(v) => params.setFilter('status', v === 'active' ? null : v)}
          />
          {hasFilters ? (
            <Button type="button" variant="ghost" onClick={() => { params.setFilter('status', null); params.setSearchInput(''); }}>
              {t('common:actions.clearFilters')}
            </Button>
          ) : null}
        </div>

        {members.error && !members.data ? (
          <ApiErrorState error={members.error} onRetry={() => void members.refetch()} what={t('users:what')} />
        ) : (
          <FadeIn className="flex flex-col gap-3">
            <DataTable
              columns={memberColumns}
              data={(members.data?.data ?? []) as MemberRow[]}
              loading={members.isLoading}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.userId}
              rowClassName={(row) => (flash && flash.id === row.userId ? (flash.state === 'changed' ? rowChangedClass : rowSettledClass) : undefined)}
              emptyState={
                <EmptyState
                  title={hasFilters ? t('users:members.empty.noMatch') : t('users:members.empty.title')}
                  description={hasFilters ? t('users:members.empty.noMatchBody') : t('users:members.empty.body')}
                  action={!hasFilters ? (inviteButton ?? undefined) : undefined}
                />
              }
            />
            {members.data && members.data.total > 0 ? (
              <Pagination
                page={members.data.page}
                pageSize={members.data.pageSize}
                total={members.data.total}
                totalPages={members.data.totalPages}
                onPageChange={params.setPage}
                onPageSizeChange={params.setPageSize}
              />
            ) : null}
          </FadeIn>
        )}
      </SectionCard>

      <SectionCard
        title={t('users:tabs.invitations')}
        description={t('users:invitations.cardDescription')}
        bodyClassName="flex flex-col gap-4 p-4"
        actions={
          <Select
            aria-label={t('users:filter.status')}
            className="w-40"
            options={invitationStatusOptions}
            value={invitationStatus}
            onValueChange={(v) => {
              setInvitationStatus(pickOf(v, INVITATION_STATUSES, 'pending'));
              setInvitationPage(1);
            }}
          />
        }
      >
        {invitations.error && !invitations.data ? (
          <ApiErrorState error={invitations.error} onRetry={() => void invitations.refetch()} what={t('users:what')} />
        ) : (
          <FadeIn className="flex flex-col gap-3">
            <DataTable
              columns={invitationColumns}
              data={invitations.data?.data ?? []}
              loading={invitations.isLoading}
              sort={null}
              onSortChange={() => undefined}
              getRowId={(row) => row.id}
              emptyState={
                <EmptyState
                  title={hasInvitationFilters ? t('users:invitations.empty.noMatch') : t('users:invitations.empty.title')}
                  description={hasInvitationFilters ? t('users:invitations.empty.noMatchBody') : t('users:invitations.empty.body')}
                />
              }
            />
            {invitations.data && invitations.data.total > invitationPageSize ? (
              <Pagination
                page={invitations.data.page}
                pageSize={invitations.data.pageSize}
                total={invitations.data.total}
                totalPages={invitations.data.totalPages}
                onPageChange={setInvitationPage}
                onPageSizeChange={(size) => {
                  setInvitationPageSize(size);
                  setInvitationPage(1);
                }}
              />
            ) : null}
          </FadeIn>
        )}
      </SectionCard>

      {inviteOpen ? <InviteMemberDialog open={inviteOpen} onOpenChange={setInviteOpen} scope={scope} /> : null}
      {dialog?.kind === 'roles' ? (
        <ChangeMemberRolesDialog open onOpenChange={closeDialog} scope={scope} member={dialog.member} onChanged={markChanged} />
      ) : null}
      {dialog?.kind === 'deactivate' ? (
        <DeactivateMemberDialog open onOpenChange={closeDialog} scope={scope} scopeName={scopeName} member={dialog.member} onChanged={markChanged} />
      ) : null}
      {dialog?.kind === 'reactivate' ? (
        <ReactivateMemberDialog open onOpenChange={closeDialog} scope={scope} member={dialog.member} onChanged={markChanged} />
      ) : null}
      <ShortcutsSheet open={helpOpen} onOpenChange={setHelpOpen} canInvite={canInvite} />
    </div>
  );
}
