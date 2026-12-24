import { MessageCircle } from 'lucide-react';

import { useAppTranslation } from '../../../shared/i18n/index.js';
import { useWhatsApp } from '../model/months.js';

/** "919876543210" as people write it: +91 98765 43210. */
const readable = (digits: string): string => (/^91\d{10}$/.test(digits) ? `+91 ${digits.slice(2, 7)} ${digits.slice(7)}` : `+${digits}`);

/** Papers can also come by WhatsApp: to which number, and from which. Shows nothing while no number is connected. */
export function WhatsAppNote({ from }: { from: { companyId: string } | { firmId: string } }) {
  const { t } = useAppTranslation('portal');
  const { data } = useWhatsApp(from);
  if (!data?.number) return null;
  const number = readable(data.number);
  const text = 'firmId' in from ? t('whatsapp.firm', { number }) : data.from ? t('whatsapp.customer', { number, from: readable(`91${data.from}`) }) : t('whatsapp.noMobile', { number });
  return (
    <p className="flex items-start gap-2 text-sm text-text-muted">
      <MessageCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-success" />
      <span>
        {text}{' '}
        <a className="font-medium text-primary hover:underline" href={`https://wa.me/${data.number}`} target="_blank" rel="noreferrer">
          {t('whatsapp.open')}
        </a>
      </span>
    </p>
  );
}
