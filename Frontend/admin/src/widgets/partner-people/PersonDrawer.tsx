import type { Member } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { PersonInputs } from './PersonInputs.js';
import { useInvalidatePartners, usePartnerRoles } from '../../entities/partner/index.js';
import { invitePartnerMember, setPartnerMemberRoles } from '../../shared/api/index.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { checkPerson, EMPTY_PERSON, trimPerson } from '../../shared/lib/person-fields.js';
import type { PersonErrors } from '../../shared/lib/person-fields.js';
import { Alert, Button, Checkbox, Drawer, Skeleton, toast } from '../../shared/ui/index.js';

export interface PersonDrawerProps {
  partnerId: string;
  /** The person whose roles change; without one the drawer invites someone new. */
  member?: Member;
  onClose: () => void;
}

/** Invite a person to the partner, or change what an existing person may do (M44). Mount it to open it. */
export function PersonDrawer({ partnerId, member, onClose }: PersonDrawerProps) {
  const { t } = useAppTranslation(['partners', 'common']);
  const invalidate = useInvalidatePartners();
  const roles = usePartnerRoles(partnerId, true);
  const [person, setPerson] = useState(EMPTY_PERSON);
  const [errors, setErrors] = useState<PersonErrors>({});
  const [roleIds, setRoleIds] = useState<string[]>(() => member?.roles.map((role) => role.roleId) ?? []);
  const [rolesMissing, setRolesMissing] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      if (member) await setPartnerMemberRoles(partnerId, member.userId, roleIds);
      else await invitePartnerMember(partnerId, { ...trimPerson(person), roleIds });
    },
    onSuccess: () => {
      void invalidate();
      toast({ tone: 'success', title: member ? t('partners:people.rolesSaved') : t('partners:people.invited', { email: person.email.trim() }) });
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
      title={member ? t('partners:people.rolesTitle', { name: member.fullName }) : t('partners:people.inviteTitle')}
      description={member ? t('partners:people.rolesDescription') : t('partners:people.inviteDescription')}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button type="submit" form="partner-person" loading={save.isPending}>
            {member ? t('partners:people.rolesSave') : t('partners:people.inviteSend')}
          </Button>
        </div>
      }
    >
      <form
        id="partner-person"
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
          <legend className="mb-1.5 text-sm font-medium text-text">{t('partners:people.roles')}</legend>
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
                hint={role.assignable ? (role.description ?? undefined) : t('partners:people.roleTooStrong')}
              />
            );
          })}
          {rolesMissing && roleIds.length === 0 ? <p className="text-sm text-danger">{t('partners:people.rolesRequired')}</p> : null}
        </fieldset>
      </form>
    </Drawer>
  );
}
