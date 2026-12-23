import { GROUP_MAX_COMPANIES, GROUP_MIN_COMPANIES } from '@books/shared';
import type { CompanyGroupView } from '@books/shared';
import { X } from 'lucide-react';
import { useState } from 'react';

import { useGroupCompanyOptions, useSaveCompanyGroup } from '../../../entities/company-group/index.js';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue.js';
import { useGroupReportsTranslation } from '../../../shared/i18n/index.js';
import { Button, Combobox, Form, toast } from '../../../shared/ui/index.js';

export interface CompanyGroupFormProps {
  /** Null for a new group. */
  group: CompanyGroupView | null;
  onSaved: (id: string) => void;
  onCancel: () => void;
}

type Company = CompanyGroupView['companies'][number];

/** M25: a name and the companies to read together. The server checks the person's rights in every company again. */
export function CompanyGroupForm({ group, onSaved, onCancel }: CompanyGroupFormProps) {
  const { t } = useGroupReportsTranslation();
  const save = useSaveCompanyGroup();

  return (
    <Form
      className="max-w-2xl"
      columns={1}
      actions="bar"
      initialValues={{ name: group?.name ?? '', companies: group?.companies ?? [] }}
      toBody={({ name, companies }) => ({ name: name.trim(), companyIds: companies.map((c) => c.id) })}
      onSubmit={async (body: { name: string; companyIds: string[] }) => {
        const saved = await save.mutateAsync({ target: group, body });
        toast({ tone: 'success', title: t('groupReports:form.saved', { name: saved.name }) });
        onSaved(saved.id);
      }}
      onCancel={onCancel}
      fields={[
        {
          name: 'name',
          type: 'text',
          label: t('groupReports:form.name'),
          placeholder: t('groupReports:form.namePlaceholder'),
          autoComplete: 'off',
          validation: { maxLength: 80, custom: (name) => ((name as string).trim() ? undefined : t('groupReports:form.error.nameRequired')) },
        },
        {
          name: 'companies',
          type: 'custom',
          label: t('groupReports:form.addCompany'),
          hint: t('groupReports:form.companiesHint'),
          validation: { custom: (list) => ((list as Company[]).length < GROUP_MIN_COMPANIES ? t('groupReports:form.error.tooFew') : undefined) },
          render: ({ value, onChange }) => <CompanyList companies={value as Company[]} onChange={onChange} />,
        },
      ]}
    />
  );
}

interface CompanyListProps {
  companies: Company[];
  onChange: (companies: Company[]) => void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}

/** Search for a company to add it; the ones added are listed below, each with a button to take it out. */
function CompanyList({ companies, onChange, ...wiring }: CompanyListProps) {
  const { t } = useGroupReportsTranslation();
  const [term, setTerm] = useState('');
  const options = useGroupCompanyOptions(useDebouncedValue(term.trim(), 250));
  const available = (options.data?.companies ?? []).filter((c) => !companies.some((x) => x.id === c.id));
  return (
    <div className="flex flex-col gap-3">
      <Combobox
        {...wiring}
        placeholder={t('groupReports:form.search')}
        emptyText={t('groupReports:form.noCompany')}
        options={available.map((c) => ({ value: c.id, label: c.name }))}
        value={null}
        loading={options.isFetching}
        disabled={companies.length >= GROUP_MAX_COMPANIES}
        onSearchChange={setTerm}
        onValueChange={(value) => {
          const company = available.find((c) => c.id === value);
          if (company) onChange([...companies, company]);
        }}
      />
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
                  onClick={() => onChange(companies.filter((x) => x.id !== c.id))}
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
