import type { RoleCatalogueItem } from '@books/shared';
import { Plus, UserCog } from 'lucide-react';
import { useState } from 'react';

import { RoleForm } from './RoleForm.js';
import { RoleSummary } from './RoleSummary.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { translateApiError, useRolesTranslation } from '../../../shared/i18n/index.js';
import { useEntitlementsView } from '../../../shared/lib/entitlements.js';
import { Alert, ApiErrorState, Button, Card, ConfirmDialog, Drawer, EmptyState, Skeleton, StatusChip, toast } from '../../../shared/ui/index.js';
import { useDeleteRole, useRoleCatalogue } from '../model/useCustomRoles.js';

type Open = { kind: 'view' | 'edit' | 'copy'; role: RoleCatalogueItem } | { kind: 'new' };

/** M48: the roles used in this company or firm. Built-in ones can be read and copied; your own can also be changed and deleted. */
export function ManageRoles({ scope }: { scope: UsersScope }) {
  const { t } = useRolesTranslation();
  const query = useRoleCatalogue(scope);
  const remove = useDeleteRole(scope);
  const planLocked = useEntitlementsView()?.lockedFeatures.includes('feature.custom_roles') === true;
  const [open, setOpen] = useState<Open | null>(null);
  const [deleting, setDeleting] = useState<RoleCatalogueItem | null>(null);

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }
  if (query.isError) return <ApiErrorState error={query.error} onRetry={() => void query.refetch()} what={t('roles:what')} />;

  const { roles, can } = query.data;
  const canCreate = can.create && !planLocked;
  const own = roles.filter((role) => role.kind === 'own');
  const ready = roles.filter((role) => role.kind !== 'own');

  async function confirmDelete(role: RoleCatalogueItem) {
    try {
      await remove.mutateAsync(role.id);
      toast({ tone: 'success', title: t('roles:toast.deleted') });
    } catch (error) {
      toast({ tone: 'danger', title: translateApiError(error) });
    } finally {
      setDeleting(null);
    }
  }

  const addButton = canCreate ? (
    <Button type="button" className="shrink-0" onClick={() => setOpen({ kind: 'new' })}>
      <Plus aria-hidden="true" className="h-4 w-4" />
      {t('roles:new')}
    </Button>
  ) : null;

  const row = (role: RoleCatalogueItem) => {
    const mine = role.kind === 'own' && role.withinReach;
    return (
      <li key={role.id}>
        <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-text">
              <span className="break-words">{role.name}</span>
              {role.offered ? null : <StatusChip tone="neutral">{t('roles:notOffered')}</StatusChip>}
            </h3>
            {role.description ? <p className="text-sm text-text-muted">{role.description}</p> : null}
            <p className="text-xs text-text-muted">
              {t('roles:people', { count: role.memberCount })}
              {role.basedOnName ? ` · ${t('roles:basedOn', { name: role.basedOnName })}` : ''}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setOpen({ kind: 'view', role })}>
              {t('roles:view')}
              <span className="sr-only"> {role.name}</span>
            </Button>
            {canCreate ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => setOpen({ kind: 'copy', role })}>
                {t('roles:copy')}
                <span className="sr-only"> {role.name}</span>
              </Button>
            ) : null}
            {mine && can.edit && !planLocked ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => setOpen({ kind: 'edit', role })}>
                {t('common:actions.edit')}
                <span className="sr-only"> {role.name}</span>
              </Button>
            ) : null}
            {mine && can.delete ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setDeleting(role)}>
                {t('roles:delete.action')}
                <span className="sr-only"> {role.name}</span>
              </Button>
            ) : null}
          </div>
        </Card>
      </li>
    );
  };

  const drawerTitle =
    open === null ? '' : open.kind === 'view' ? open.role.name : open.kind === 'edit' ? t('roles:form.edit') : t('roles:form.create');

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      {planLocked ? <Alert tone="info" title={t('roles:locked.title')} description={t('roles:locked.body')} /> : null}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 className="text-base font-semibold text-text">{t('roles:own.title')}</h2>
          {own.length > 0 ? addButton : null}
        </div>
        {own.length > 0 ? (
          <ul className="flex flex-col gap-3">{own.map(row)}</ul>
        ) : (
          <Card>
            <EmptyState icon={UserCog} title={t('roles:empty.title')} description={t('roles:empty.body')} action={addButton} />
          </Card>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-base font-semibold text-text">{t('roles:builtIn.title')}</h2>
          <p className="text-sm text-text-muted">{t('roles:builtIn.body')}</p>
        </div>
        <ul className="flex flex-col gap-3">{ready.map(row)}</ul>
      </section>

      <Drawer
        open={open !== null}
        onOpenChange={(next) => {
          if (!next) setOpen(null);
        }}
        title={drawerTitle}
      >
        {open === null ? null : open.kind === 'view' ? (
          <RoleSummary permissionKeys={open.role.permissionKeys} />
        ) : (
          <RoleForm
            key={open.kind === 'new' ? 'new' : `${open.kind}:${open.role.id}`}
            scope={scope}
            catalogue={query.data}
            role={open.kind === 'edit' ? open.role : null}
            copyOf={open.kind === 'copy' ? open.role : null}
            onDone={() => setOpen(null)}
          />
        )}
      </Drawer>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(next) => {
          if (!next) setDeleting(null);
        }}
        title={t('roles:delete.title', { name: deleting?.name ?? '' })}
        description={t('roles:delete.body')}
        confirmLabel={t('roles:delete.action')}
        tone="danger"
        onConfirm={async () => {
          if (deleting) await confirmDelete(deleting);
        }}
      />
    </div>
  );
}
