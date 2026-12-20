import type { AuditFacetsResponse } from '@books/shared';
import { useEffect, useMemo, useState } from 'react';

import { AUDIT_PRESETS, hasActiveAuditFilters, isAuditPreset } from './filters.js';
import type { AuditFilterState } from './filters.js';
import { useAuditLabels } from './labels.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import { FilterBar, FormField, Input, Select } from '../../../shared/ui/index.js';
import type { FilterChip } from '../../../shared/ui/index.js';

const ALL = '__all__';
const SCOPES = ['platform', 'partner', 'ca_firm', 'company'] as const;

export interface AuditFiltersProps {
  state: AuditFilterState;
  onChange: (patch: Partial<AuditFilterState>) => void;
  onClear: () => void;
  facets: AuditFacetsResponse | undefined;
  /** Platform scope adds the Scope filter and the Company chip; a partner admin sees neither. */
  platform: boolean;
  /** Already formatted, e.g. "128 entries". */
  resultCount?: string;
}

/** The filters bar (D2). State lives in the URL (owned by the page); this only renders and reports changes. */
export function AuditFilters({ state, onChange, onClear, facets, platform, resultCount }: AuditFiltersProps) {
  const { t } = useAppTranslation('audit');
  const labels = useAuditLabels();

  // The record id is typed text: commit to the URL after a short pause, not on every keystroke.
  const [idDraft, setIdDraft] = useState(state.entityId);
  useEffect(() => setIdDraft(state.entityId), [state.entityId]);
  useEffect(() => {
    if (idDraft === state.entityId) return undefined;
    const timer = window.setTimeout(() => onChange({ entityId: idDraft }), 400);
    return () => window.clearTimeout(timer);
  }, [idDraft, state.entityId, onChange]);

  const actionOptions = useMemo(() => {
    const names = [...(facets?.actions ?? [])];
    if (state.action && !names.includes(state.action)) names.push(state.action);
    return names.map((name) => ({ value: name, label: labels.action(name) })).sort((a, b) => a.label.localeCompare(b.label));
  }, [facets, state.action, labels]);

  const userOptions = useMemo(() => {
    const actors = (facets?.actors ?? []).map((actor) => ({ value: actor.id, label: actor.name ?? actor.email ?? actor.id }));
    if (state.user && !actors.some((actor) => actor.value === state.user)) actors.push({ value: state.user, label: state.user });
    return actors.sort((a, b) => a.label.localeCompare(b.label));
  }, [facets, state.user]);

  const entityOptions = useMemo(() => {
    const types = new Set(facets?.entityTypes ?? []);
    if (state.entityType) types.add(state.entityType);
    return [...types].map((type) => ({ value: type, label: labels.entityType(type) })).sort((a, b) => a.label.localeCompare(b.label));
  }, [facets, state.entityType, labels]);

  const scopeOptions = useMemo(() => {
    const available = facets?.scopeTypes?.length ? facets.scopeTypes : [...SCOPES];
    const values = new Set<string>(available);
    if (state.scopeType) values.add(state.scopeType);
    return [...values].map((value) => ({ value, label: labels.scope(value) }));
  }, [facets, state.scopeType, labels]);

  const chips: FilterChip[] = [];
  if (state.preset !== '30d') chips.push({ key: 'preset', label: t(`range.${state.preset}`), onRemove: () => onChange({ preset: '30d', from: '', to: '' }) });
  if (state.user) {
    const name = userOptions.find((option) => option.value === state.user)?.label ?? state.user;
    chips.push({ key: 'user', label: `${t('filter.user')}: ${name}`, onRemove: () => onChange({ user: '' }) });
  }
  if (platform && state.scopeType) chips.push({ key: 'scope', label: `${t('filter.scope')}: ${labels.scope(state.scopeType)}`, onRemove: () => onChange({ scopeType: '' }) });
  if (platform && state.companyId) chips.push({ key: 'company', label: t('filter.companyChip', { id: state.companyId.slice(0, 8) }), onRemove: () => onChange({ companyId: '' }) });
  if (state.action) chips.push({ key: 'action', label: `${t('filter.action')}: ${labels.action(state.action)}`, onRemove: () => onChange({ action: '' }) });
  if (state.entityType) chips.push({ key: 'entityType', label: `${t('filter.entityType')}: ${labels.entityType(state.entityType)}`, onRemove: () => onChange({ entityType: '' }) });
  if (state.entityId) chips.push({ key: 'entityId', label: `${t('filter.entityId')}: ${state.entityId}`, onRemove: () => onChange({ entityId: '' }) });
  if (state.requestId) chips.push({ key: 'requestId', label: t('filter.sameAction'), onRemove: () => onChange({ requestId: '' }) });
  const active = hasActiveAuditFilters(state);

  return (
    <FilterBar chips={chips} {...(active ? { onClearAll: onClear } : {})} {...(resultCount ? { resultCount } : {})}>
      <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FormField label={t('filter.range')}>
          <Select
            value={state.preset}
            onValueChange={(value) => {
              if (isAuditPreset(value)) onChange({ preset: value });
            }}
            options={AUDIT_PRESETS.map((preset) => ({ value: preset, label: t(`range.${preset}`) }))}
          />
        </FormField>
        {state.preset === 'custom' ? (
          <>
            <FormField label={t('filter.from')}>
              <Input type="date" value={state.from} max={state.to || undefined} onChange={(event) => onChange({ from: event.target.value })} />
            </FormField>
            <FormField label={t('filter.to')}>
              <Input type="date" value={state.to} min={state.from || undefined} onChange={(event) => onChange({ to: event.target.value })} />
            </FormField>
          </>
        ) : null}
        {platform ? (
          <FormField label={t('filter.scope')}>
            <Select
              value={state.scopeType || ALL}
              onValueChange={(value) => onChange({ scopeType: value === ALL ? '' : value })}
              options={[{ value: ALL, label: t('filter.allScopes') }, ...scopeOptions]}
            />
          </FormField>
        ) : null}
        <FormField label={t('filter.user')}>
          <Select
            value={state.user || ALL}
            onValueChange={(value) => onChange({ user: value === ALL ? '' : value })}
            options={[{ value: ALL, label: t('filter.allUsers') }, ...userOptions]}
          />
        </FormField>
        <FormField label={t('filter.action')}>
          <Select
            value={state.action || ALL}
            onValueChange={(value) => onChange({ action: value === ALL ? '' : value })}
            options={[{ value: ALL, label: t('filter.allActions') }, ...actionOptions]}
          />
        </FormField>
        <FormField label={t('filter.entityType')}>
          <Select
            value={state.entityType || ALL}
            onValueChange={(value) => onChange({ entityType: value === ALL ? '' : value })}
            options={[{ value: ALL, label: t('filter.allRecordTypes') }, ...entityOptions]}
          />
        </FormField>
        <FormField label={t('filter.entityId')}>
          <Input value={idDraft} maxLength={120} placeholder={t('filter.entityIdPlaceholder')} onChange={(event) => setIdDraft(event.target.value)} />
        </FormField>
      </div>
    </FilterBar>
  );
}
