import type { HsnKind } from '@books/shared';

import { enumLabel } from '../../../shared/i18n/index.js';
import type { MastersT } from '../../../shared/i18n/index.js';

const HSN_KINDS: readonly HsnKind[] = ['hsn', 'sac'];

export function hsnKindOptions(t: MastersT): { value: HsnKind; label: string }[] {
  return HSN_KINDS.map((value) => ({ value, label: enumLabel(t, 'hsnKind', value) }));
}

/** The digit-length hint shown under the code field, matching the service's own rule (`code` is 4/6/8 digits for `hsn`, exactly 6 for `sac`). */
export function hsnCodeLengthHint(t: MastersT, kind: HsnKind): string {
  return kind === 'hsn' ? t('masters:hsnCode.field.code.hintHsn') : t('masters:hsnCode.field.code.hintSac');
}
