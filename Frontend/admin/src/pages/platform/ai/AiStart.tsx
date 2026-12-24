import type { AiProblem, AiSettingsView } from '@books/shared';
import { AI_KEY_MAX } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle } from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';

import { AI_SETTINGS_KEY } from './keys.js';
import { removeAiKey, setAiKey, switchAi, testAi } from '../../../shared/api/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { formatRelative } from '../../../shared/lib/retention-format.js';
import { Alert, Button, ConfirmDialog, FormDialog, SectionCard, StatusChip, toast } from '../../../shared/ui/index.js';

function Step({ done, title, text, children }: { done: boolean; title: string; text: string; children: ReactNode }) {
  const { t } = useAppTranslation('ai');
  const Icon = done ? CheckCircle2 : Circle;
  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${done ? 'text-success' : 'text-text-muted'}`} aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-medium text-text">
            {title}
            <span className="sr-only"> ({t(done ? 'start.done' : 'start.toDo')})</span>
          </p>
          <p className="text-sm text-text-muted">{text}</p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2 pl-8 sm:pl-0">{children}</div>
    </li>
  );
}

/** Enter the key, try it, switch it on. Each step opens the next; the server checks the order again. */
export function AiStart({ settings }: { settings: AiSettingsView }) {
  const { t, i18n } = useAppTranslation('ai');
  const queryClient = useQueryClient();
  const canEdit = usePermission('settings.edit');
  const [open, setOpen] = useState<'key' | 'remove' | 'on' | 'off' | null>(null);
  const [problem, setProblem] = useState<AiProblem | null>(null);
  const keep = (next: AiSettingsView) => queryClient.setQueryData(AI_SETTINGS_KEY, next);
  const onError = (error: unknown) => toast({ tone: 'danger', title: translateApiError(error) });

  const test = useMutation({
    mutationFn: testAi,
    onSuccess: (result) => {
      keep(result.settings);
      setProblem(result.problem);
      if (result.ok) toast({ tone: 'success', title: t('test.works') });
    },
    onError,
  });
  /** Used by the confirm windows: they stay open when it throws. */
  const change = async (work: () => Promise<AiSettingsView>, done: string) => {
    try {
      keep(await work());
      setProblem(null);
      toast({ tone: 'success', title: done });
    } catch (error) {
      onError(error);
      throw error;
    }
  };

  const hasKey = settings.keyEnding !== null;
  const works = hasKey && settings.tested?.ok === true;
  const company = t(`provider.${settings.provider}.name`);
  const when = settings.tested ? formatRelative(settings.tested.at, i18n.language) : '';
  return (
    <SectionCard
      title={t('start.title')}
      description={t('start.description')}
      actions={<StatusChip tone={settings.on ? 'success' : 'neutral'}>{t(settings.on ? 'start.isOn' : 'start.isOff')}</StatusChip>}
    >
      {problem ? (
        <Alert tone="danger" title={t('test.failed')} description={t(`problem.${problem}`)} className="mb-4" />
      ) : null}
      <ol className="divide-y divide-border">
        <Step done title={t('start.company', { company })} text={t('start.companyText')}>
          {null}
        </Step>
        <Step done={hasKey} title={t('key.title')} text={settings.keyEnding ? t('key.saved', { ending: settings.keyEnding }) : t('key.none', { company })}>
          {canEdit ? (
            <>
              <Button variant={hasKey ? 'secondary' : 'primary'} onClick={() => setOpen('key')}>
                {t(hasKey ? 'key.replace' : 'key.enter')}
              </Button>
              {hasKey ? (
                <Button variant="ghost" onClick={() => setOpen('remove')}>
                  {t('key.remove')}
                </Button>
              ) : null}
            </>
          ) : null}
        </Step>
        <Step done={works} title={t('test.title')} text={settings.tested ? t(settings.tested.ok ? 'test.lastOk' : 'test.lastFailed', { when }) : t('test.none')}>
          {canEdit ? (
            <Button variant="secondary" disabled={!hasKey} loading={test.isPending} onClick={() => test.mutate()}>
              {t('test.run')}
            </Button>
          ) : null}
        </Step>
        <Step done={settings.on} title={t(settings.on ? 'switch.isOn' : 'switch.title')} text={t(settings.on ? 'switch.onText' : works ? 'switch.ready' : 'switch.first')}>
          {canEdit ? (
            <Button variant={settings.on ? 'secondary' : 'primary'} disabled={!settings.on && !works} onClick={() => setOpen(settings.on ? 'off' : 'on')}>
              {t(settings.on ? 'switch.turnOff' : 'switch.turnOn')}
            </Button>
          ) : null}
        </Step>
      </ol>

      {open === 'key' ? (
        <FormDialog
          title={t(hasKey ? 'key.replace' : 'key.enter')}
          description={t('key.dialog', { company })}
          initialValues={{ key: '' }}
          fields={[{ name: 'key', type: 'password', label: t('key.label'), hint: t('key.hint'), required: true, autoComplete: 'off', autoFocus: true, validation: { minLength: 8, maxLength: AI_KEY_MAX, pattern: /^\s*[\x21-\x7e]+\s*$/, message: t('key.wrong') } }]}
          submitLabel={t('key.save')}
          onSubmit={async (_body, { values }) => {
            keep(await setAiKey(values.key.trim()));
            setProblem(null);
            setOpen(null);
            toast({ tone: 'success', title: t('key.done') });
          }}
          onClose={() => setOpen(null)}
        />
      ) : null}
      <ConfirmDialog
        open={open === 'remove'}
        onOpenChange={() => setOpen(null)}
        tone="danger"
        title={t('key.removeTitle')}
        description={t('key.removeText')}
        confirmLabel={t('key.remove')}
        onConfirm={() => change(removeAiKey, t('key.removed'))}
      />
      <ConfirmDialog
        open={open === 'on'}
        onOpenChange={() => setOpen(null)}
        title={t('switch.onTitle')}
        description={t('switch.onDescription', { company })}
        confirmLabel={t('switch.turnOn')}
        onConfirm={() => change(() => switchAi(true), t('switch.nowOn'))}
      />
      <ConfirmDialog
        open={open === 'off'}
        onOpenChange={() => setOpen(null)}
        title={t('switch.offTitle')}
        description={t('switch.offDescription')}
        confirmLabel={t('switch.turnOff')}
        onConfirm={() => change(() => switchAi(false), t('switch.nowOff'))}
      />
    </SectionCard>
  );
}
