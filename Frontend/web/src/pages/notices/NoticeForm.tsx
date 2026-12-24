import { noticeTax } from '@books/shared';
import type { NoticeBody, NoticeDetail } from '@books/shared';
import type { ZodType, ZodTypeDef } from 'zod';

import { getNoticePeople } from '../../shared/api/notices.js';
import { useModuleQuery } from '../../shared/hooks/useModuleData.js';
import { useNoticesTranslation } from '../../shared/i18n/index.js';
import { blankToNull } from '../../shared/lib/blank-to-null.js';
import { todayIso } from '../../shared/lib/dates.js';
import { Form } from '../../shared/ui/index.js';

/** The select cannot hold an empty value, so "nobody" has its own. */
const NOBODY = 'nobody';

interface NoticeFormProps<B extends NoticeBody> {
  notice?: NoticeDetail | undefined;
  /** `noticeBody` for a new one, `noticeUpdateBody` to change it. */
  schema: ZodType<B, ZodTypeDef, unknown>;
  onSubmit: (body: B) => Promise<unknown>;
  onCancel: () => void;
}

/** What the notice says, typed from the paper. */
export function NoticeForm<B extends NoticeBody>({ notice, schema, onSubmit, onCancel }: NoticeFormProps<B>) {
  const { t } = useNoticesTranslation();
  const people = useModuleQuery(['notices', 'people'], getNoticePeople).data?.people ?? [];
  // Someone who has since left the company stays readable on their notices.
  const gone = notice?.handler && !people.some((p) => p.id === notice.handler?.id) ? [notice.handler] : [];
  return (
    <Form
      schema={schema}
      initialValues={{
        subject: notice?.subject ?? '',
        tax: (notice?.tax ?? 'income_tax') as string,
        reference: notice?.reference ?? '',
        section: notice?.section ?? '',
        period: notice?.period ?? '',
        receivedOn: notice?.receivedOn ?? todayIso(),
        replyBy: notice?.replyBy ?? '',
        demand: notice?.demand ?? '',
        handlerId: notice?.handler?.id ?? NOBODY,
        notes: notice?.notes ?? '',
      }}
      toBody={(v) => ({
        ...blankToNull(v),
        handlerId: v.handlerId === NOBODY ? null : v.handlerId,
        ...(notice ? { version: notice.version } : {}),
      })}
      onSubmit={onSubmit}
      onCancel={onCancel}
      fields={[
        {
          name: 'subject',
          label: t('notices:field.subject'),
          type: 'text',
          required: true,
          wide: true,
          validation: { maxLength: 200 },
        },
        {
          name: 'tax',
          label: t('notices:field.tax'),
          type: 'select',
          required: true,
          options: noticeTax.options.map((v) => ({
            value: v,
            label: t(`notices:tax.${v}`),
          })),
        },
        {
          name: 'reference',
          label: t('notices:field.reference'),
          type: 'text',
          validation: { maxLength: 80 },
        },
        {
          name: 'receivedOn',
          label: t('notices:field.receivedOn'),
          type: 'date',
          required: true,
        },
        {
          name: 'replyBy',
          label: t('notices:field.replyBy'),
          type: 'date',
          required: true,
          hint: t('notices:hint.replyBy'),
        },
        {
          name: 'handlerId',
          label: t('notices:field.handler'),
          type: 'select',
          options: [
            { value: NOBODY, label: t('notices:nobody') },
            ...[...people, ...gone].map((p) => ({
              value: p.id,
              label: p.name,
            })),
          ],
        },
        { name: 'demand', label: t('notices:field.demand'), type: 'money' },
        {
          name: 'section',
          label: t('notices:field.section'),
          type: 'text',
          validation: { maxLength: 60 },
          hint: t('notices:hint.section'),
        },
        {
          name: 'period',
          label: t('notices:field.period'),
          type: 'text',
          validation: { maxLength: 40 },
          hint: t('notices:hint.period'),
        },
        {
          name: 'notes',
          label: t('notices:field.notes'),
          type: 'textarea',
          wide: true,
          validation: { maxLength: 4000 },
        },
      ]}
    />
  );
}
