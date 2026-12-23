import type { RoleCatalogue, RoleCatalogueItem } from '@books/shared';

import { PermissionPicker } from './PermissionPicker.js';
import type { UsersScope } from '../../../shared/api/users.js';
import { useRolesTranslation } from '../../../shared/i18n/index.js';
import { Alert, Form, asTyped, toast } from '../../../shared/ui/index.js';
import { useSaveRole } from '../model/useCustomRoles.js';

export interface RoleFormProps {
  scope: UsersScope;
  catalogue: RoleCatalogue;
  /** The role to change, or null to make one. */
  role: RoleCatalogueItem | null;
  /** The role to start a new one from. */
  copyOf: RoleCatalogueItem | null;
  onDone: () => void;
}

interface Values {
  /** The role a new one starts from; blank for none. */
  startFrom: string;
  name: string;
  description: string;
  permissionKeys: string[];
}

/** M48: make or change a role: its name, and what people with it can do. Only rights the person holds can be ticked. */
export function RoleForm({ scope, catalogue, role, copyOf, onDone }: RoleFormProps) {
  const { t } = useRolesTranslation();
  const save = useSaveRole(scope);
  const available = new Set<string>(catalogue.grantableKeys);
  const within = (keys: readonly string[] = []) => keys.filter((key) => available.has(key));
  const roleOf = (id: string) => catalogue.roles.find((r) => r.id === id);
  const source = role ?? copyOf;

  async function submit({ startFrom, name, description, permissionKeys }: Values) {
    await save.mutateAsync({
      target: role ? { id: role.id, version: role.version } : null,
      basedOnRoleId: roleOf(startFrom)?.id ?? null,
      body: { name: name.trim(), description: description.trim(), permissionKeys: [...permissionKeys].sort() },
    });
    toast({ tone: 'success', title: role ? t('roles:toast.updated') : t('roles:toast.created') });
    onDone();
  }

  return (
    <Form
      columns={1}
      initialValues={
        {
          startFrom: copyOf?.id ?? '',
          name: role?.name ?? (copyOf ? t('roles:form.copyName', { name: copyOf.name }) : ''),
          description: source?.description ?? '',
          permissionKeys: within(source?.permissionKeys),
        } as Values
      }
      // Starting from another role ticks what that role can do.
      derive={(patch) => (patch.startFrom === undefined ? patch : { ...patch, permissionKeys: within(roleOf(patch.startFrom)?.permissionKeys) })}
      toBody={asTyped}
      onSubmit={submit}
      onCancel={onDone}
      notice={role && role.memberCount > 0 ? <Alert tone="info" title={t('roles:form.inUse', { count: role.memberCount })} /> : null}
      fields={[
        {
          name: 'startFrom',
          type: 'select',
          label: t('roles:form.startFrom'),
          show: () => role === null,
          hint: ({ startFrom }) => (within(roleOf(startFrom)?.permissionKeys).length < (roleOf(startFrom)?.permissionKeys.length ?? 0) ? t('roles:form.leftOut') : t('roles:form.startFromHint')),
          options: [{ value: '', label: t('roles:form.empty') }, ...catalogue.roles.map((r) => ({ value: r.id, label: r.name }))],
        },
        { name: 'name', type: 'text', label: t('roles:form.name'), required: true, placeholder: t('roles:form.namePlaceholder'), validation: { maxLength: 60 } },
        { name: 'description', type: 'textarea', label: t('roles:form.description'), rows: 2, validation: { maxLength: 200 } },
        {
          name: 'permissionKeys',
          type: 'custom',
          label: t('roles:form.permissions'),
          hint: t('roles:form.permissionsHint'),
          validation: { custom: (keys) => ((keys as string[]).length === 0 ? t('roles:form.permissionsRequired') : undefined) },
          render: ({ value, onChange }) => (
            <PermissionPicker
              available={catalogue.grantableKeys}
              selected={new Set(value as string[])}
              onChange={(next) => onChange([...next])}
              firm={scope.kind === 'ca_firm'}
            />
          ),
        },
      ]}
    />
  );
}
