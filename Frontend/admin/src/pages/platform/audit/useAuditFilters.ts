import type { AuditFacetsResponse } from '@books/shared';

import { AUDIT_PRESETS, isAuditPreset } from './filters.js';
import type { AuditFilterState } from './filters.js';
import { useAuditLabels } from './labels.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import type { FilterField, FilterValues, TableFilterConfig } from '../../../shared/ui/index.js';

const DEFAULT_PRESET = '30d';
const SCOPES = ['platform', 'partner', 'ca_firm', 'company'] as const;

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
/** The choice that is already in the address stays on offer, even when the list no longer has it. */
const withChosen = (names: readonly string[], chosen: string) => [...new Set(chosen ? [...names, chosen] : names)];

/** The Filters button of the audit log (D2). The state lives in the address bar and belongs to the page. */
export function useAuditFilters(
  state: AuditFilterState,
  onChange: (patch: Partial<AuditFilterState>) => void,
  onClear: () => void,
  facets: AuditFacetsResponse | undefined,
  /** The platform's own team can also filter by portal level and business; a partner's admin cannot. */
  platform: boolean,
): TableFilterConfig {
  const { t } = useAppTranslation('audit');
  const labels = useAuditLabels();

  const people = (facets?.actors ?? []).map((actor) => ({ value: actor.id, label: actor.name ?? actor.email ?? actor.id }));
  if (state.user && !people.some((person) => person.value === state.user)) people.push({ value: state.user, label: state.user });

  const fields = (picked: FilterValues): FilterField[] => [
    {
      type: 'select',
      name: 'preset',
      label: t('filter.range'),
      placeholder: t(`range.${DEFAULT_PRESET}`),
      options: AUDIT_PRESETS.filter((preset) => preset !== DEFAULT_PRESET).map((preset) => ({ value: preset, label: t(`range.${preset}`) })),
    },
    { type: 'daterange', hidden: picked.preset !== 'custom', label: t('filter.dates'), from: 'from', to: 'to' },
    { type: 'select', name: 'user', label: t('filter.user'), placeholder: t('filter.allUsers'), options: people.sort(byLabel) },
    {
      type: 'select',
      name: 'scopeType',
      hidden: !platform,
      label: t('filter.scope'),
      placeholder: t('filter.allScopes'),
      options: withChosen(facets?.scopeTypes?.length ? facets.scopeTypes : SCOPES, state.scopeType).map((scope) => ({ value: scope, label: labels.scope(scope) })),
    },
    {
      type: 'select',
      name: 'action',
      label: t('filter.action'),
      placeholder: t('filter.allActions'),
      options: withChosen(facets?.actions ?? [], state.action)
        .map((name) => ({ value: name, label: labels.action(name) }))
        .sort(byLabel),
    },
    {
      type: 'select',
      name: 'entityType',
      label: t('filter.entityType'),
      placeholder: t('filter.allRecordTypes'),
      options: withChosen(facets?.entityTypes ?? [], state.entityType)
        .map((type) => ({ value: type, label: labels.entityType(type) }))
        .sort(byLabel),
    },
    { type: 'text', name: 'entityId', label: t('filter.entityId'), placeholder: t('filter.entityIdPlaceholder') },
    // These two are set by a link in an entry, so they are here only to be taken off.
    {
      type: 'checkbox',
      name: 'companyId',
      on: state.companyId,
      hidden: !platform || !state.companyId,
      label: t('filter.companyChip', { id: state.companyId.slice(0, 8) }),
    },
    { type: 'checkbox', name: 'requestId', on: state.requestId, hidden: !state.requestId, label: t('filter.sameAction') },
  ];

  return {
    fields,
    values: { ...state, preset: state.preset === DEFAULT_PRESET ? undefined : state.preset },
    onApply: ({ preset, ...rest }) => {
      const patch: Partial<AuditFilterState> = Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, value ?? '']));
      if (preset !== undefined) patch.preset = isAuditPreset(preset ?? '') ? (preset as AuditFilterState['preset']) : DEFAULT_PRESET;
      onChange(patch);
    },
    onClear,
  };
}
