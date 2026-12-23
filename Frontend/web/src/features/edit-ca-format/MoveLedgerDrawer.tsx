import { CA_FORMAT_HEADS, caFormatHeadBody, caFormatSideOf } from '@books/shared';
import type { CaBalanceSheetResponse } from '@books/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { caBalanceSheetKeys, moveCaLedger } from '../../shared/api/caBalanceSheet.js';
import { useCompanyKey } from '../../shared/hooks/useCompanyKey.js';
import { translateApiError, useAppTranslation } from '../../shared/i18n/index.js';
import { Alert, Button, Combobox, Drawer, RecordForm, toast } from '../../shared/ui/index.js';

/** Puts one ledger on another line of the layout, and lists the ones already moved so they can go back. */
export function MoveLedgerDrawer({ data, onClose }: { data: CaBalanceSheetResponse; onClose: () => void }) {
  const { t } = useAppTranslation('reports');
  const queryClient = useQueryClient();
  const companyKey = useCompanyKey();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const moved = data.ledgers.filter((l) => l.chosen);
  const refresh = () => queryClient.invalidateQueries({ queryKey: caBalanceSheetKeys.all(companyKey) });

  async function putBack(ledgerId: string) {
    setBusy(true);
    setProblem(null);
    try {
      await moveCaLedger({ ledgerId, head: null });
      await refresh();
    } catch (error) {
      setProblem(translateApiError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer open onOpenChange={(open) => !open && onClose()} title={t('caFormat.move.title')} description={t('caFormat.move.description')}>
      <div className="flex flex-col gap-6">
        <RecordForm
          columns={1}
          schema={caFormatHeadBody}
          initial={{ ledgerId: '', head: '' }}
          submitLabel={t('caFormat.move.submit')}
          onCancel={onClose}
          derive={(patch) => ({ ...patch, ...(patch.ledgerId ? { head: data.ledgers.find((l) => l.ledgerId === patch.ledgerId)?.head ?? '' } : {}) })}
          toBody={(v) => v}
          onSubmit={async (body) => {
            await moveCaLedger(body);
            await refresh();
            toast({ tone: 'success', title: t('caFormat.move.done') });
            onClose();
          }}
          fields={[
            {
              name: 'ledgerId',
              label: t('caFormat.move.ledger'),
              kind: 'custom',
              required: true,
              render: (value, onChange) => (
                <Combobox
                  options={data.ledgers.map((l) => ({ value: l.ledgerId, label: l.name, hint: t(`caFormat.head.${l.head}`) }))}
                  value={(value as string) || null}
                  onValueChange={(next) => onChange(next ?? '')}
                />
              ),
            },
            {
              name: 'head',
              label: t('caFormat.move.line'),
              kind: 'select',
              required: true,
              options: CA_FORMAT_HEADS.map((head) => ({ value: head, label: `${t(`caFormat.head.${head}`)} (${t(`caFormat.move.${caFormatSideOf(head)}`)})` })),
            },
          ]}
        />
        {problem ? <Alert tone="danger" title={problem} /> : null}
        {moved.length > 0 ? (
          <section aria-label={t('caFormat.move.moved')}>
            <h3 className="text-sm font-semibold text-text">{t('caFormat.move.moved')}</h3>
            <ul className="mt-2 divide-y divide-border rounded-md border border-border">
              {moved.map((l) => (
                <li key={l.ledgerId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-text">{l.name}</span>
                    <span className="block text-text-muted">{t(`caFormat.head.${l.head}`)}</span>
                  </span>
                  <Button type="button" size="sm" variant="outline" disabled={busy} aria-label={t('caFormat.move.backOf', { name: l.name })} onClick={() => void putBack(l.ledgerId)}>
                    {t('caFormat.move.back')}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </Drawer>
  );
}
