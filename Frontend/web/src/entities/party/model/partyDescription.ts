import type { PartyResponse } from '@books/shared';

import { resolveStateName } from './partyDisplay.js';
import { enumLabel } from '../../../shared/i18n/index.js';
import type { MastersT } from '../../../shared/i18n/index.js';
import { formatDrCr, formatMoney } from '../../../shared/lib/money.js';
import type { DescriptionItem } from '../../../shared/ui/index.js';

/** The view-mode field list for a party's `master-detail-panel` (`DescriptionList`). */
export function partyDescriptionItems(party: PartyResponse, t: MastersT): DescriptionItem[] {
  return [
    { label: t('masters:party.field.partyType.label'), value: enumLabel(t, 'partyType', party.partyType) },
    { label: t('masters:party.field.legalName.label'), value: party.legalName ?? '—' },
    { label: t('masters:party.field.alias.label'), value: party.alias ?? '—' },
    { label: t('masters:party.field.gstin.label'), value: party.gstin ?? '—' },
    { label: t('masters:party.field.pan.label'), value: party.pan ?? '—' },
    { label: t('masters:party.field.stateCode.label'), value: resolveStateName(t, party.stateCode) },
    { label: t('masters:party.field.phone.label'), value: party.phone ?? '—' },
    { label: t('masters:party.field.email.label'), value: party.email ?? '—' },
    { label: t('masters:party.field.address.label'), value: [party.addressLine1, party.addressLine2, party.city, party.pincode].filter(Boolean).join(', ') || '—' },
    ...(party.udyamNumber ? [{ label: t('masters:party.field.udyamNumber.label'), value: party.udyamNumber }] : []),
    ...(party.cin ? [{ label: t('masters:party.field.cin.label'), value: party.cin }] : []),
    ...(party.uin ? [{ label: t('masters:party.field.uin.label'), value: party.uin }] : []),
    ...(party.bankAccountNumber || party.bankName || party.bankIfsc
      ? [{ label: t('masters:party.form.section.bank'), value: [party.bankName, party.bankAccountNumber, party.bankIfsc].filter(Boolean).join(', ') }]
      : []),
    { label: t('masters:party.field.openingBalance.label'), value: formatDrCr(party.openingBalance, party.openingDrCr) },
    { label: t('masters:party.field.creditDays.label'), value: party.creditDays === null ? '—' : String(party.creditDays) },
    ...(party.partyType === 'supplier'
      ? []
      : [{ label: t('masters:party.form.creditLimit.label'), value: party.creditLimit === null ? t('masters:party.form.creditLimit.none') : formatMoney(party.creditLimit) }]),
  ];
}
