import { PORTAL_UPLOAD_KINDS } from '@books/shared';
import type { PortalUploadKind } from '@books/shared';

import { PAPER_KIND_ICONS } from '../../../entities/customer-paper/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { SectionCard } from '../../../shared/ui/index.js';

/** The one thing a customer comes for: tap what you have, and send it. */
export function SendPapersCard({ accountant, onPick }: { accountant: string | null; onPick: (kind: PortalUploadKind) => void }) {
  const { t } = useAppTranslation('portal');
  return (
    <SectionCard title={accountant ? t('home.sendTo', { accountant }) : t('send.open')} description={t('home.sendHint')}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {PORTAL_UPLOAD_KINDS.map((kind) => {
          const Icon = PAPER_KIND_ICONS[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onPick(kind)}
              className="flex min-h-28 flex-col items-center justify-center gap-3 rounded-lg border border-border bg-surface p-3 text-center text-sm font-medium text-text transition-colors last:col-span-2 hover:border-primary hover:bg-primary-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:last:col-span-1"
            >
              <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-subtle text-primary">
                <Icon className="h-5 w-5" />
              </span>
              {t(`kind.${kind}`)}
            </button>
          );
        })}
      </div>
    </SectionCard>
  );
}
