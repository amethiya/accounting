import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { translateApiError } from '../../shared/i18n/index.js';
import { toast } from '../../shared/ui/index.js';

/** Opens a page of the customer's books: from the firm's inbox the app switches to that customer first. */
export function useOpenInBooks() {
  const navigate = useNavigate();
  const { context, switchToCompany } = useActingContext();
  const current = context?.kind === 'company' ? context.companyId : null;
  return useCallback(
    async (companyId: string, path: string): Promise<boolean> => {
      if (current === companyId) {
        void navigate(path);
        return true;
      }
      try {
        await switchToCompany(companyId, path);
        return true;
      } catch (error) {
        toast({ tone: 'danger', title: translateApiError(error) });
        return false;
      }
    },
    [current, navigate, switchToCompany],
  );
}
