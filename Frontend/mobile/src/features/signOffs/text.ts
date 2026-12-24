import type { SignOffStatus, SignOffView } from '@books/shared';

import { signOffText } from '../../shared/i18n';
import type { Language } from '../../shared/i18n';
import type { Tone } from '../../shared/ui';
import { periodText } from '../alerts/sentence';

export const signOffTone: Record<SignOffStatus, Tone> = { waiting: 'info', approved: 'success', changes_asked: 'warning', cancelled: 'neutral', outdated: 'warning' };
export const signOffTitle = (s: Pick<SignOffView, 'kind' | 'period'>, language: Language): string => signOffText('subject', s.kind, { period: periodText(s.period, language) });
