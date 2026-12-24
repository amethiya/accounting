import type { StatementUploadResponse } from '@books/shared';
import { STATEMENT_PASSWORD_MAX_LENGTH } from '@books/shared';
import { RotateCcw } from 'lucide-react';

import { retryStatementUpload } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { useStatementTranslation } from '../../../shared/i18n/index.js';
import { isPasswordFailure } from '../../../shared/lib/statement-format.js';
import { Button, Form, asTyped, toast } from '../../../shared/ui/index.js';

export interface RetryUploadFormProps {
  upload: StatementUploadResponse;
}

/**
 * Retry for a failed upload (`statement.create`). When the failure was a
 * missing or wrong PDF password, the form also asks for the password; it is
 * sent once in the request body and never stored.
 */
export function RetryUploadForm({ upload }: RetryUploadFormProps) {
  const { t } = useStatementTranslation();
  const canCreate = usePermission('statement.create');
  const invalidate = useInvalidateStatement();
  const askPassword = upload.fileType === 'pdf' && isPasswordFailure(upload.failureCode);
  if (!canCreate) return null;

  return (
    <Form
      columns={1}
      initialValues={{ password: '' }}
      toBody={asTyped}
      onSubmit={async ({ password }: { password: string }) => {
        await retryStatementUpload(upload.id, askPassword ? { password } : {});
        toast({ tone: 'info', title: t('statement:upload.retry.toast') });
        void invalidate();
      }}
      fields={[
        {
          name: 'password',
          type: 'password',
          label: t('statement:upload.sheet.field.password.label'),
          hint: t('statement:upload.retry.passwordHint'),
          required: true,
          autoComplete: 'off',
          show: () => askPassword,
          validation: { maxLength: STATEMENT_PASSWORD_MAX_LENGTH },
        },
      ]}
      actions={({ busy }) => (
        <Button type="submit" className="self-start" loading={busy}>
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          {t('common:actions.retry')}
        </Button>
      )}
    />
  );
}
