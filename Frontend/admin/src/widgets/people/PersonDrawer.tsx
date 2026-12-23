import type { Member } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { PersonInputs } from './PersonInputs.js';
import { useAssignableRoles, useInvalidatePeople } from '../../entities/person/index.js';
import { inviteMember, setMemberRoles } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { checkPerson, EMPTY_PERSON, trimPerson } from '../../shared/lib/person-fields.js';
import type { PersonErrors } from '../../shared/lib/person-fields.js';
import { Alert, Button, Checkbox, Drawer, Skeleton, toast } from '../../shared/ui/index.js';

export interface PersonDrawerProps {
  team: string;
  /** The person whose roles change; without one the drawer invites someone new. */
  member?: Member;
  onChanged?: () => void;
  onClose: () => void;
}

/** Invite a person to a team, or change what an existing person may do (M44). Mount it to open it. */
export function PersonDrawer({ team, member, onChanged, onClose }: PersonDrawerProps) {
  const { t } = useAppTranslation(['people', 'common']);
  const invalidate = useInvalidatePeople();
  const roles = useAssignableRoles(team);
  const [person, setPerson] = useState(EMPTY_PERSON);
  const [errors, setErrors] = useState<PersonErrors>({});
  const [roleIds, setRoleIds] = useState<string[]>(() => member?.roles.map((role) => role.roleId) ?? []);
  const [rolesMissing, setRolesMissing] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      if (member) await setMemberRoles(team, member.userId, roleIds);
      else await inviteMember(team, { ...trimPerson(person), roleIds });
    },
    onSuccess: () => {
      void invalidate();
      onChanged?.();
      toast({ tone: 'success', title: member ? t('people:rolesSaved') : t('people:invited', { email: person.email.trim() }) });
      onClose();
    },
  });

  const submit = () => {
    const found = member ? {} : checkPerson(person);
    setErrors(found);
    setRolesMissing(roleIds.length === 0);
    if (Object.keys(found).length === 0 && roleIds.length > 0) save.mutate();
  };

  return (
    <Drawer
      open
      onOpenChange={(open) => !open && !save.isPending && onClose()}
      title={member ? t('people:rolesTitle', { name: member.fullName }) : t('people:inviteTitle')}
      description={member ? t('people:rolesDescription') : t('people:inviteDescription')}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="submit" form="team-person" loading={save.isPending}>
            {member ? t('people:rolesSave') : t('people:inviteSend')}
          </Button>
        </div>
      }
    >
      <form
        id="team-person"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {save.isError ? <Alert tone="danger" title={translateApiError(save.error)} /> : null}
        {member ? null : <PersonInputs value={person} errors={errors} onChange={setPerson} />}
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium text-text">{t('people:roles')}</legend>
          {roles.isPending ? <Skeleton className="h-16 w-full" /> : null}
          {roles.isError ? <Alert tone="danger" title={translateApiError(roles.error)} /> : null}
          {(roles.data ?? []).map((role) => {
            const held = roleIds.includes(role.roleId);
            return (
              <Checkbox
                key={role.roleId}
                checked={held}
                disabled={!role.assignable && !held}
                onChange={(e) => setRoleIds((ids) => (e.target.checked ? [...ids, role.roleId] : ids.filter((id) => id !== role.roleId)))}
                label={role.name}
                hint={role.assignable ? (role.description ?? undefined) : t('people:roleTooStrong')}
              />
            );
          })}
          {rolesMissing && roleIds.length === 0 ? <p className="text-sm text-danger">{t('people:rolesRequired')}</p> : null}
        </fieldset>
      </form>
    </Drawer>
  );
}
