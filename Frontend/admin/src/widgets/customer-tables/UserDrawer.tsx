import { emailToLoginId } from '@books/shared';
import type { AdminUser } from '@books/shared';
import { BookUser, Building2, Handshake, Server } from 'lucide-react';

import { UserStateChip } from '../../entities/customer/index.js';
import { UserActions } from '../../features/manage-user/index.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { formatDate } from '../../shared/lib/dates.js';
import { formatDateTimeIst } from '../../shared/lib/retention-format.js';
import { Alert, DescriptionList, Drawer, FormActions } from '../../shared/ui/index.js';

const PLACE_ICON = { platform: Server, partner: Handshake, ca_firm: BookUser, company: Building2 } as const;

/** One person: how to reach them, where they work and as what, and what the platform may do about their sign-in. */
export function UserDrawer({ user, onChange, onClose }: { user: AdminUser; onChange: (user: AdminUser) => void; onClose: () => void }) {
  const { t, i18n } = useAppTranslation('customers');
  return (
    <Drawer open onOpenChange={(open) => !open && onClose()} title={user.fullName} description={emailToLoginId(user.email)} footer={user.canManage ? <FormActions sticky={false} className="border-t-0 bg-transparent" end={<UserActions user={user} onDone={onChange} />} /> : undefined}>
      <div className="flex flex-col gap-6">
        {user.state === 'active' ? null : <Alert tone={user.state === 'invited' ? 'info' : 'warning'} title={t(`user.note.${user.state}`)} />}
        <DescriptionList
          items={[
            { label: t('users.state'), value: <UserStateChip state={user.state} /> },
            { label: t('user.phone'), value: user.phone ?? t('user.noPhone') },
            { label: t('users.lastSignIn'), value: user.lastLoginAt ? formatDateTimeIst(user.lastLoginAt, i18n.language) : t('never') },
            { label: t('user.mfa'), value: t(user.mfaEnabled ? 'user.mfaOn' : 'user.mfaOff') },
            { label: t('firms.joined'), value: formatDate(user.createdAt) },
          ]}
        />
        <section aria-labelledby="user-places">
          <h3 id="user-places" className="mb-2 text-sm font-semibold text-text">
            {t('user.places')}
          </h3>
          {user.places.length === 0 ? <p className="text-sm text-text-muted">{t('users.nowhere')}</p> : null}
          <ul className="flex flex-col divide-y divide-border">
            {user.places.map((place) => {
              const Icon = PLACE_ICON[place.scopeType];
              return (
                <li key={`${place.scopeType}:${place.scopeId ?? ''}`} className="flex items-start gap-3 py-2.5 text-sm">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block font-medium text-text">{place.name ?? t('users.platform')}</span>
                    <span className="block text-text-muted">{place.roles.join(', ')}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          {user.placeCount > user.places.length ? <p className="pt-2 text-sm text-text-muted">{t('users.more', { count: user.placeCount - user.places.length })}</p> : null}
        </section>
      </div>
    </Drawer>
  );
}
