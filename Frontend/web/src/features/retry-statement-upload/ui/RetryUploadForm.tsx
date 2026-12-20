import type { StatementUploadResponse } from '@books/shared';
import { STATEMENT_PASSWORD_MAX_LENGTH } from '@books/shared';
import { useMutation } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { retryStatementUpload } from '../../../shared/api/statement.js';
import { useInvalidateStatement } from '../../../shared/hooks/useInvalidateStatement.js';
import { usePermission } from '../../../shared/hooks/usePermission.js';
import { translateApiError, useStatementTranslation } from '../../../shared/i18n/index.js';
import { isPasswordFailure } from '../../../shared/lib/statement-format.js';
import { Alert, Button, FormField, Input, toast } from '../../../shared/ui/index.js';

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
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const askPassword = upload.fileType === 'pdf' && isPasswordFailure(upload.failureCode);

  const mutation = useMutation({
    mutationFn: () => retryStatementUpload(upload.id, askPassword && password ? { password } : {}),
    onSuccess: () => {
      setPassword('');
      setError(null);
      toast({ tone: 'info', title: t('statement:upload.retry.toast') });
      void invalidate();
    },
    onError: (e) => {
      setError(translateApiError(e));
    },
  });

  if (!canCreate) {
    return null;
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
    >
      {error ? <Alert tone="danger" title={error} /> : null}
      {askPassword ? (
        <FormField
          label={t('statement:upload.sheet.field.password.label')}
          required
          hint={t('statement:upload.retry.passwordHint')}
        >
          <Input
            type="password"
            autoComplete="off"
            maxLength={STATEMENT_PASSWORD_MAX_LENGTH}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </FormField>
      ) : null}
      <div>
        <Button type="submit" loading={mutation.isPending} disabled={askPassword && password.length === 0}>
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
          {t('common:actions.retry')}
        </Button>
      </div>
    </form>
  );
}
