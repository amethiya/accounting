import { GROUP_MAX_COMPANIES, GROUP_MIN_COMPANIES } from '@books/shared';
import type { CompanyGroupView } from '@books/shared';
import { X } from 'lucide-react';
import { useState } from 'react';

import { useGroupCompanyOptions, useSaveCompanyGroup } from '../../../entities/company-group/index.js';
import { ApiError } from '../../../shared/api/client.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { translateApiError, useGroupReportsTranslation } from '../../../shared/i18n/index.js';
import { withDefined } from '../../../shared/lib/optional-props.js';
import { Alert, Button, Combobox, FormActions, FormField, Input, toast } from '../../../shared/ui/index.js';

export interface CompanyGroupFormProps {
  /** Null for a new group. */
  group: CompanyGroupView | null;
  onSaved: (id: string) => void;
  onCancel: () => void;
}

/** M25: a name and the companies to read together. The server checks the person's rights in every company again. */
export function CompanyGroupForm({ group, onSaved, onCancel }: CompanyGroupFormProps) {
  const { t } = useGroupReportsTranslation();
  const save = useSaveCompanyGroup();
  const [name, setName] = useState(group?.name ?? '');
  const [companies, setCompanies] = useState(group?.companies ?? []);
  const [term, setTerm] = useState('');
  const options = useGroupCompanyOptions(useDebouncedValue(term.trim(), 250));
  const [errors, setErrors] = useState<{ name?: 'nameRequired' | 'nameTaken'; companies?: 'tooFew' }>({});
  const [banner, setBanner] = useState<string | null>(null);
  const available = (options.data?.companies ?? []).filter((c) => !companies.some((x) => x.id === c.id));

  async function submit() {
    const found = { ...(name.trim() ? {} : { name: 'nameRequired' as const }), ...(companies.length < GROUP_MIN_COMPANIES ? { companies: 'tooFew' as const } : {}) };
    setErrors(found);
    setBanner(null);
    if (Object.keys(found).length > 0) return;
    try {
      const saved = await save.mutateAsync({ target: group, body: { name: name.trim(), companyIds: companies.map((c) => c.id) } });
      toast({ tone: 'success', title: t('groupReports:form.saved', { name: saved.name }) });
      onSaved(saved.id);
    } catch (error) {
      if (error instanceof ApiError && error.reason === 'GROUP_NAME_TAKEN') setErrors({ name: 'nameTaken' });
      else setBanner(translateApiError(error));
    }
  }

  return (
    <form
      className="flex max-w-2xl flex-col gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {banner ? <Alert tone="danger" title={banner} /> : null}
      <FormField label={t('groupReports:form.name')} required {...withDefined('error', errors.name ? t(`groupReports:form.error.${errors.name}`) : undefined)}>
        <Input value={name} maxLength={80} autoComplete="off" placeholder={t('groupReports:form.namePlaceholder')} onChange={(e) => setName(e.target.value)} />
      </FormField>
      <FormField
        label={t('groupReports:form.addCompany')}
        required
        hint={t('groupReports:form.companiesHint')}
        {...withDefined('error', errors.companies ? t(`groupReports:form.error.${errors.companies}`) : undefined)}
      >
        <Combobox
          placeholder={t('groupReports:form.search')}
          emptyText={t('groupReports:form.noCompany')}
          options={available.map((c) => ({ value: c.id, label: c.name }))}
          value={null}
          loading={options.isFetching}
          disabled={companies.length >= GROUP_MAX_COMPANIES}
          onSearchChange={setTerm}
          onValueChange={(value) => {
            const company = available.find((c) => c.id === value);
            if (company) setCompanies([...companies, company]);
          }}
        />
      </FormField>
      {companies.length > 0 ? (
        <ul aria-label={t('groupReports:list.companies')} className="divide-y divide-border rounded-lg border border-border bg-surface">
          {companies.map((c) => {
            const label = c.name ?? t('groupReports:list.noAccess');
            return (
              <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                {label}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 w-8 p-0"
                  aria-label={t('groupReports:form.remove', { name: label })}
                  onClick={() => setCompanies(companies.filter((x) => x.id !== c.id))}
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <FormActions
        start={
          <Button type="button" variant="secondary" disabled={save.isPending} onClick={onCancel}>
            {t('common:actions.cancel')}
          </Button>
        }
        end={
          <Button type="submit" loading={save.isPending}>
            {t('common:actions.save')}
          </Button>
        }
      />
    </form>
  );
}
