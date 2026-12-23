import { Copy, MessageCircle } from 'lucide-react';

import { useLoginMessage } from './useLoginMessage.js';
import type { SharedLogin } from './useLoginMessage.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, toast } from '../../shared/ui/index.js';

/** The starting password, shown this once, with the two ways to hand it over. */
export function LoginSecretCard({ login }: { login: SharedLogin }) {
  const { t } = useAppTranslation('portal');
  const { messageOf, whatsappOf } = useLoginMessage();
  async function copy() {
    try {
      await navigator.clipboard.writeText(messageOf(login));
      toast({ tone: 'success', title: t('logins.copied') });
    } catch {
      toast({ tone: 'warning', title: t('logins.copyFailed') });
    }
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-primary bg-primary-subtle p-4" role="status">
      <p className="text-sm font-semibold text-text">{t('logins.ready', { name: login.fullName })}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
        <dt className="text-text-muted">{t('logins.loginId')}</dt>
        <dd className="break-all font-medium text-text">{login.loginId}</dd>
        {login.password !== null ? (
          <>
            <dt className="text-text-muted">{t('logins.password')}</dt>
            <dd className="select-all break-all font-mono text-base font-semibold text-text">{login.password}</dd>
          </>
        ) : null}
      </dl>
      <Alert tone={login.password === null ? 'info' : 'warning'} title={login.password === null ? t('logins.samePassword') : t('logins.shownOnce')} />
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <a href={whatsappOf(login)} target="_blank" rel="noreferrer">
            <MessageCircle aria-hidden="true" className="h-4 w-4" />
            {t('logins.whatsapp')}
          </a>
        </Button>
        <Button type="button" variant="outline" onClick={() => void copy()}>
          <Copy aria-hidden="true" className="h-4 w-4" />
          {t('logins.copy')}
        </Button>
      </div>
    </div>
  );
}
