import { CA_FORMAT_TEXTS, CA_FORMAT_TEXT_MAX, VALIDATION_CODES } from '@books/shared';
import type { CaBalanceSheetResponse, CaFormatTextKey } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';

import { caBalanceSheetKeys, saveCaNote } from '../../shared/api/caBalanceSheet.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';
import { useAppTranslation } from '../../shared/i18n/index.js';
import { Drawer, Form, toast } from '../../shared/ui/index.js';

type Texts = Record<CaFormatTextKey, string>;
const text = z.string().trim().max(CA_FORMAT_TEXT_MAX, VALIDATION_CODES.TOO_LONG);
const schema = z.object({ policies: text, borrowings: text, msme: text, contingent: text, other: text });

/** The notes only a person can write. Each one is saved for this year; a year without its own shows the last one. */
export function WrittenNotesDrawer({ data, onClose }: { data: CaBalanceSheetResponse; onClose: () => void }) {
  const { t } = useAppTranslation('reports');
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const saved = new Map(data.texts.map((x) => [x.key, x]));
  const initial = Object.fromEntries(CA_FORMAT_TEXTS.map((key) => [key, saved.get(key)?.text ?? ''])) as Texts;
  const asOf = data.columns[0]!.asOf;

  return (
    <Drawer
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('caFormat.write.title')}
      description={t('caFormat.write.description', { year: data.financialYear.label })}
    >
      <Form<Texts, Texts>
        columns={1}
        schema={schema}
        initialValues={initial}
        toBody={(v) => v}
        onCancel={onClose}
        onSubmit={async (body) => {
          try {
            for (const key of CA_FORMAT_TEXTS) {
              if (body[key] !== initial[key]) await saveCaNote({ asOf, key, text: body[key], expectedVersion: saved.get(key)?.version ?? null });
            }
          } finally {
            // Some may be saved before one fails: the page must show those.
            void queryClient.invalidateQueries({ queryKey: caBalanceSheetKeys.all(companyKey) });
          }
          toast({ tone: 'success', title: t('caFormat.write.done') });
          onClose();
        }}
        fields={CA_FORMAT_TEXTS.map((key) => {
          const from = saved.get(key)?.carriedFrom;
          return {
            name: key,
            label: t(`caFormat.text.${key}`),
            hint: from ? t('caFormat.carried', { year: from }) : t(`caFormat.write.hint.${key}`),
            type: 'textarea' as const,
            validation: { maxLength: CA_FORMAT_TEXT_MAX },
          };
        })}
      />
    </Drawer>
  );
}
