import { TASK_TITLE_MAX, TASK_TITLE_MIN } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { DUE, dueDate } from './due';
import type { Due } from './due';
import { createTask } from '../../shared/api/endpoints';
import { errorText, useT } from '../../shared/i18n';
import { useSession } from '../../shared/session/store';
import { useWorkspaceKey } from '../../shared/session/useAccess';
import { Button, Choices, Field, Notice, Sheet, Txt } from '../../shared/ui';

/** A note to oneself while away from the desk. Giving work to others, and repeating work, stay on the website. */
export function AddTask({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const { t } = useT();
  const key = useWorkspaceKey();
  const queryClient = useQueryClient();
  const userId = useSession((s) => s.user?.id ?? '');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<Due>('today');
  const [titleError, setTitleError] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => createTask({ title: title.trim(), dueOn: dueDate(due), assigneeId: userId }),
    onSuccess: async () => {
      setTitle('');
      onAdded();
      await queryClient.invalidateQueries({ queryKey: [...key, 'tasks'] });
    },
  });
  const close = () => {
    add.reset();
    setTitleError(null);
    onClose();
  };
  const submit = () => {
    if (title.trim().length < TASK_TITLE_MIN) return setTitleError(t('tasks.tooShort', { min: TASK_TITLE_MIN }));
    setTitleError(null);
    add.mutate();
  };
  return (
    <Sheet open={open} title={t('tasks.add')} busy={add.isPending} onClose={close}>
      {add.error ? <Notice tone="danger">{errorText(add.error)}</Notice> : null}
      <Field label={t('tasks.what')} hint={t('tasks.whatHint')} value={title} onChangeText={setTitle} error={titleError} maxLength={TASK_TITLE_MAX} />
      <Choices label={t('tasks.when')} value={due} onChange={setDue} options={DUE.map((d) => ({ key: d, label: t(`tasks.due.${d}`) }))} />
      <Txt as="small" color="textMuted">{t('tasks.forMe')}</Txt>
      <Button label={t('tasks.add')} busy={add.isPending} onPress={submit} />
      <Button kind="plain" label={t('actions.cancel')} disabled={add.isPending} onPress={close} />
    </Sheet>
  );
}
