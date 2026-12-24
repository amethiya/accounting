import type { SubmitDetails } from '@books/ui';

import { ApiError } from '../api/client.js';
import { useMastersTranslation } from '../i18n/index.js';
import { toast } from '../ui/index.js';

export interface SaveRecordOptions<V extends object, R extends { id: string }> {
  /** The record being edited, or nothing for a new one. */
  record: R | undefined;
  create: (values: V) => Promise<R>;
  /** The whole edit as the server expects it; only the changed values of it are sent. */
  patchOf: (values: V) => object;
  update: (id: string, patch: Record<string, unknown>) => Promise<R>;
  /** What the record is called in the message ("Asha Traders added"). */
  nameOf: (record: R) => string;
  onSaved: (record: R) => void;
  onCancel: () => void;
  /** Other words than "created", "updated" and "no longer exists". */
  words?: { created: (name: string) => string; updated: (name: string) => string; gone: string } | undefined;
}

/**
 * `onSubmit` for a `Form` that adds or edits one record: a new record is created, an edit sends only what changed (nothing
 * changed just closes the form), the person sees a message, and a record someone else deleted closes the form.
 */
export function useSaveRecord<V extends object, R extends { id: string }>({ record, create, patchOf, update, nameOf, onSaved, onCancel, words }: SaveRecordOptions<V, R>) {
  const { t } = useMastersTranslation();
  const say = words ?? {
    created: (name: string) => t('masters:common.toast.created', { name }),
    updated: (name: string) => t('masters:common.toast.updated', { name }),
    gone: t('masters:common.detail.recordGone'),
  };

  return async (values: V, { changed }: SubmitDetails<V>) => {
    try {
      if (!record) {
        const created = await create(values);
        toast({ tone: 'success', title: say.created(nameOf(created)) });
        onSaved(created);
        return;
      }
      const names = new Set<string>(changed);
      const patch = Object.fromEntries(Object.entries(patchOf(values)).filter(([name]) => names.has(name)));
      if (Object.keys(patch).length === 0) {
        onCancel();
        return;
      }
      const updated = await update(record.id, patch);
      toast({ tone: 'success', title: say.updated(nameOf(updated)) });
      onSaved(updated);
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
      toast({ tone: 'danger', title: say.gone });
      onCancel();
    }
  };
}
