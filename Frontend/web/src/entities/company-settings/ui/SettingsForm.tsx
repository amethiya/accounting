import { SectionFooter } from './SectionFooter.js';
import { Card, Form } from '../../../shared/ui/index.js';
import type { FormProps } from '../../../shared/ui/index.js';

export interface SettingsFormProps<V extends object, B> extends Omit<FormProps<V, B>, 'actions' | 'readOnly' | 'onCancel' | 'submitLabel'> {
  canEdit: boolean;
  saveLabel?: string | undefined;
}

/** One settings section: the shared `Form` in a card, with a single Save bar at the foot (T-4016 D2). */
export function SettingsForm<V extends object, B>({ canEdit, saveLabel, ...form }: SettingsFormProps<V, B>) {
  return (
    <Card className="max-w-3xl overflow-hidden">
      <Form
        {...form}
        className="gap-0"
        bodyClassName="p-4 sm:p-6"
        readOnly={!canEdit}
        actions={({ busy, dirty }) => <SectionFooter busy={busy} readOnly={!canEdit} dirty={dirty} disabled={!dirty} {...(saveLabel ? { saveLabel } : {})} />}
      />
    </Card>
  );
}
