import type { RoleCatalogue, RoleCatalogueItem } from '@books/shared';
import { useState } from 'react';
import type { FormEvent } from 'react';

import { PermissionPicker } from './PermissionPicker.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { translateApiError, useRolesTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, FormField, Input, Select, Textarea, toast } from '../../../shared/ui/index.js';
import { useSaveRole } from '../model/useCustomRoles.js';

const EMPTY = 'empty';

export interface RoleFormProps {
  scope: UsersScope;
  catalogue: RoleCatalogue;
  /** The role to change, or null to make one. */
  role: RoleCatalogueItem | null;
  /** The role to start a new one from. */
  copyOf: RoleCatalogueItem | null;
  onDone: () => void;
}

/** M48: make or change a role: its name, and what people with it can do. Only rights the person holds can be ticked. */
export function RoleForm({ scope, catalogue, role, copyOf, onDone }: RoleFormProps) {
  const { t } = useRolesTranslation();
  const save = useSaveRole(scope);
  const available = new Set(catalogue.grantableKeys);
  const within = (keys: readonly string[]) => new Set(keys.filter((key) => available.has(key)));
  const [name, setName] = useState(role?.name ?? (copyOf ? t('roles:form.copyName', { name: copyOf.name }) : ''));
  const [description, setDescription] = useState((role ?? copyOf)?.description ?? '');
  const [startFrom, setStartFrom] = useState(copyOf?.id ?? EMPTY);
  const [selected, setSelected] = useState(() => within((role ?? copyOf)?.permissionKeys ?? []));
  const [tried, setTried] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const source = catalogue.roles.find((r) => r.id === startFrom);
  const leftOut = source !== undefined && !source.permissionKeys.every((key) => available.has(key));
  const nameError = tried && name.trim() === '' ? t('roles:form.nameRequired') : undefined;
  const nothing = tried && selected.size === 0;

  function chooseStart(id: string) {
    setStartFrom(id);
    setSelected(within(catalogue.roles.find((r) => r.id === id)?.permissionKeys ?? []));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    setBanner(null);
    if (name.trim() === '' || selected.size === 0) return;
    try {
      await save.mutateAsync({
        target: role ? { id: role.id, version: role.version } : null,
        basedOnRoleId: source?.id ?? null,
        body: { name: name.trim(), description: description.trim(), permissionKeys: [...selected].sort() },
      });
      toast({ tone: 'success', title: role ? t('roles:toast.updated') : t('roles:toast.created') });
      onDone();
    } catch (error) {
      setBanner(translateApiError(error));
    }
  }

  return (
    <form className="flex flex-col gap-6" noValidate onSubmit={(e) => void submit(e)}>
      <fieldset disabled={save.isPending} className="flex flex-col gap-4">
        {banner ? <Alert tone="danger" title={banner} /> : null}
        {role && role.memberCount > 0 ? <Alert tone="info" title={t('roles:form.inUse', { count: role.memberCount })} /> : null}
        {role ? null : (
          <FormField label={t('roles:form.startFrom')} hint={t('roles:form.startFromHint')}>
            <Select
              value={startFrom}
              onValueChange={chooseStart}
              options={[{ value: EMPTY, label: t('roles:form.empty') }, ...catalogue.roles.map((r) => ({ value: r.id, label: r.name }))]}
            />
          </FormField>
        )}
        {!role && leftOut ? <Alert tone="info" title={t('roles:form.leftOut')} /> : null}
        <FormField label={t('roles:form.name')} required {...withDefined('error', nameError)}>
          <Input value={name} maxLength={60} placeholder={t('roles:form.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
        </FormField>
        <FormField label={t('roles:form.description')}>
          <Textarea value={description} maxLength={200} rows={2} onChange={(e) => setDescription(e.target.value)} />
        </FormField>
        <div className="flex flex-col gap-3">
          <div>
            <h2 className="text-base font-semibold text-text">{t('roles:form.permissions')}</h2>
            <p className="text-sm text-text-muted">{t('roles:form.permissionsHint')}</p>
          </div>
          {nothing ? (
            <p role="alert" className="text-sm text-danger">
              {t('roles:form.permissionsRequired')}
            </p>
          ) : null}
          <PermissionPicker available={catalogue.grantableKeys} selected={selected} onChange={setSelected} firm={scope.kind === 'ca_firm'} />
        </div>
      </fieldset>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="secondary" onClick={onDone} disabled={save.isPending}>
          {t('common:actions.cancel')}
        </Button>
        <Button type="submit" loading={save.isPending}>
          {t('common:actions.save')}
        </Button>
      </div>
    </form>
  );
}
