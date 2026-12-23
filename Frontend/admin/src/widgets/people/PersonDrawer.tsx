import type { Member } from '@books/shared';
import { useRef } from 'react';

import { useAssignableRoles, useInvalidatePeople } from '../../entities/person/index.js';
import { inviteMember, setMemberRoles } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { EMPTY_PERSON, personProblem, trimPerson } from '../../shared/lib/person-fields.js';
import type { PersonFields } from '../../shared/lib/person-fields.js';
import { Alert, Drawer, Form, asTyped, toast } from '../../shared/ui/index.js';
import type { FormHandle } from '../../shared/ui/index.js';

export interface PersonDrawerProps {
  team: string;
  /** The person whose roles change; without one the drawer invites someone new. */
  member?: Member;
  onChanged?: () => void;
  onClose: () => void;
}

interface Values extends PersonFields {
  roleIds: string[];
}

/** Invite a person to a team, or change what an existing person may do (M44). Mount it to open it. */
export function PersonDrawer({ team, member, onChanged, onClose }: PersonDrawerProps) {
  const { t } = useAppTranslation(['people', 'common']);
  const invalidate = useInvalidatePeople();
  const roles = useAssignableRoles(team);
  const form = useRef<FormHandle>(null);
  const isNew = member === undefined;

  async function save({ roleIds, ...person }: Values) {
    if (member) await setMemberRoles(team, member.userId, roleIds);
    else await inviteMember(team, { ...trimPerson(person), roleIds });
    void invalidate();
    onChanged?.();
    toast({ tone: 'success', title: member ? t('people:rolesSaved') : t('people:invited', { email: person.email.trim() }) });
    onClose();
  }

  return (
    <Drawer
      open
      onOpenChange={() => form.current?.cancel()}
      title={member ? t('people:rolesTitle', { name: member.fullName }) : t('people:inviteTitle')}
      description={member ? t('people:rolesDescription') : t('people:inviteDescription')}
    >
      <Form
        handle={form}
        actions="bar"
        columns={1}
        submitLabel={member ? t('people:rolesSave') : t('people:inviteSend')}
        initialValues={{ ...EMPTY_PERSON, roleIds: member?.roles.map((role) => role.roleId) ?? [] } as Values}
        toBody={asTyped}
        onSubmit={save}
        onCancel={onClose}
        notice={roles.isError ? <Alert tone="danger" title={translateApiError(roles.error)} /> : null}
        fields={[
          { name: 'fullName', type: 'text', label: t('people:person.fullName'), required: true, autoComplete: 'off', show: () => isNew, validation: { custom: (value) => personProblem('fullName', value as string) } },
          { name: 'email', type: 'email', label: t('people:person.email'), required: true, autoComplete: 'off', show: () => isNew, validation: { custom: (value) => personProblem('email', value as string) } },
          {
            name: 'phone',
            type: 'phone',
            label: t('people:person.phone'),
            hint: t('people:person.phoneHint'),
            required: true,
            autoComplete: 'off',
            show: () => isNew,
            validation: { custom: (value) => personProblem('phone', value as string) },
          },
          {
            name: 'roleIds',
            type: 'checkboxGroup',
            label: t('people:roles'),
            required: t('people:rolesRequired'),
            optionsLoading: roles.isPending,
            // A role the person already holds can be taken away even by someone who could not give it.
            options: ({ roleIds }) =>
              (roles.data ?? []).map((role) => ({
                value: role.roleId,
                label: role.name,
                description: role.assignable ? (role.description ?? undefined) : t('people:roleTooStrong'),
                disabled: !role.assignable && !roleIds.includes(role.roleId),
              })),
          },
        ]}
      />
    </Drawer>
  );
}
