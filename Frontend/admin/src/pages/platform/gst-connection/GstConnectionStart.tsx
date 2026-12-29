import { GST_CONNECT_KEY_MAX } from '@books/shared';
import type { GstConnectProblem, GstConnectView } from '@books/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { GST_CONNECTION_KEY } from './keys.js';
import { removeGstConnectionKey, setGstConnectionKey, switchGstConnection, testGstConnection } from '../../../shared/api/index.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useAppTranslation } from '../../../shared/i18n/index.js';
import { formatRelative } from '../../../shared/lib/retention-format.js';
import { Alert, Button, ConfirmDialog, FormDialog, SectionCard, StatusChip, toast } from '../../../shared/ui/index.js';
import { SetupStep } from '../SetupStep.js';

/** Enter the key, try it, switch it on. Practice needs only the last step. The server checks the order again. */
export function GstConnectionStart({ settings }: { settings: GstConnectView }) {
  const { t, i18n } = useAppTranslation('gstConnection');
  const queryClient = useQueryClient();
  const canEdit = usePermission('settings.edit');
  const [open, setOpen] = useState<'key' | 'remove' | 'switch' | null>(null);
  const [problem, setProblem] = useState<GstConnectProblem | null>(null);
  const keep = (next: GstConnectView) => queryClient.setQueryData(GST_CONNECTION_KEY, next);
  const onError = (error: unknown) => toast({ tone: 'danger', title: translateApiError(error) });

  const test = useMutation({
    mutationFn: testGstConnection,
    onSuccess: (result) => {
      keep(result.settings);
      setProblem(result.problem);
      if (result.ok) toast({ tone: 'success', title: t('test.works') });
    },
    onError,
  });
  /** Used by the confirm windows: they stay open when it throws. */
  const change = async (work: () => Promise<GstConnectView>, done: string) => {
    try {
      keep(await work());
      setProblem(null);
      toast({ tone: 'success', title: done });
    } catch (error) {
      onError(error);
      throw error;
    }
  };

  const sample = settings.provider === 'sample';
  const practice = sample || !settings.isLive;
  const hasKey = settings.keyEnding !== null;
  const works = sample || (hasKey && settings.tested?.ok === true);
  const company = t(`provider.${settings.provider}.name`);
  const state = (done: boolean) => ({ done, state: t(done ? 'start.done' : 'start.toDo') });
  return (
    <SectionCard
      title={t('start.title')}
      description={t(sample ? 'start.practiceDescription' : 'start.description')}
      actions={<StatusChip tone={!settings.on ? 'neutral' : practice ? 'warning' : 'success'}>{t(!settings.on ? 'start.isOff' : practice ? 'start.isOnPractice' : 'start.isOn')}</StatusChip>}
    >
      {problem ? <Alert tone="danger" title={t('test.failed')} description={t(`problem.${problem}`)} className="mb-4" /> : null}
      <ol className="divide-y divide-border">
        {sample ? null : (
          <>
            <SetupStep {...state(hasKey)} title={t('key.title')} text={settings.keyEnding ? t('key.saved', { ending: settings.keyEnding }) : t('key.none', { company })}>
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
            </SetupStep>
            <SetupStep
              {...state(works)}
              title={t('test.title')}
              text={settings.tested ? t(settings.tested.ok ? 'test.lastOk' : 'test.lastFailed', { when: formatRelative(settings.tested.at, i18n.language) }) : t('test.none')}
            >
              {canEdit ? (
                <Button variant="secondary" disabled={!hasKey} loading={test.isPending} onClick={() => test.mutate()}>
                  {t('test.run')}
                </Button>
              ) : null}
            </SetupStep>
          </>
        )}
        <SetupStep {...state(settings.on)} title={t(settings.on ? 'switch.isOn' : 'switch.title')} text={settings.on ? t('switch.onText', { count: settings.companies }) : t(works ? 'switch.ready' : 'switch.first')}>
          {canEdit ? (
            <Button variant={settings.on ? 'secondary' : 'primary'} disabled={!settings.on && !works} onClick={() => setOpen('switch')}>
              {t(settings.on ? 'switch.turnOff' : 'switch.turnOn')}
            </Button>
          ) : null}
        </SetupStep>
      </ol>

      {open === 'key' ? (
        <FormDialog
          title={t(hasKey ? 'key.replace' : 'key.enter')}
          description={t('key.dialog', { company })}
          initialValues={{ key: '' }}
          fields={[{ name: 'key', type: 'password', label: t('key.label'), hint: t('key.hint'), required: true, autoComplete: 'off', autoFocus: true, validation: { minLength: 8, maxLength: GST_CONNECT_KEY_MAX, pattern: /^\s*[\x21-\x7e]+\s*$/, message: t('key.wrong') } }]}
          submitLabel={t('key.save')}
          onSubmit={async (_body, { values }) => {
            keep(await setGstConnectionKey(values.key.trim()));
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
        onConfirm={() => change(removeGstConnectionKey, t('key.removed'))}
      />
      <ConfirmDialog
        open={open === 'switch'}
        onOpenChange={() => setOpen(null)}
        title={t(settings.on ? 'switch.offTitle' : 'switch.onTitle')}
        description={settings.on ? t('switch.offText') : practice ? t('switch.onPractice') : t('switch.onLive', { company })}
        confirmLabel={t(settings.on ? 'switch.turnOff' : 'switch.turnOn')}
        onConfirm={() => change(() => switchGstConnection(!settings.on), t(settings.on ? 'switch.nowOff' : 'switch.nowOn'))}
      />
    </SectionCard>
  );
}
