import type { AuditFacetsResponse } from '@books/shared';

import { AUDIT_PRESETS, DEFAULT_AUDIT_PRESET, actionModule, isAuditPreset, useAuditLabels } from '../../../entities/audit-entry/index.js';
import type { AuditFilterState } from '../../../entities/audit-entry/index.js';
import { useAppTranslation } from '../../../shared/i18n/index.js';
import type { FilterField, FilterValues, TableFilterConfig } from '../../../shared/ui/index.js';

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
/** The choice that is already in the address stays on offer, even when the list no longer has it. */
const withChosen = (names: readonly string[], chosen: string) => [...new Set(chosen ? [...names, chosen] : names)];

/** The Filters button of the audit log (D2). The state lives in the address bar and belongs to the page. */
export function useAuditLogFilters(
  state: AuditFilterState,
  onChange: (patch: Partial<AuditFilterState>) => void,
  onClear: () => void,
  facets: AuditFacetsResponse | undefined,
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
      placeholder: t(`range.${DEFAULT_AUDIT_PRESET}`),
      options: AUDIT_PRESETS.filter((preset) => preset !== DEFAULT_AUDIT_PRESET).map((preset) => ({ value: preset, label: t(`range.${preset}`) })),
    },
    { type: 'daterange', hidden: picked.preset !== 'custom', label: t('filter.dates'), from: 'from', to: 'to' },
    { type: 'select', name: 'user', label: t('filter.user'), placeholder: t('filter.allUsers'), options: people.sort(byLabel) },
    {
      type: 'select',
      name: 'area',
      label: t('filter.area'),
      placeholder: t('filter.allAreas'),
      options: withChosen((facets?.actions ?? []).map(actionModule), state.area)
        .map((area) => ({ value: area, label: labels.area(area) }))
        .sort(byLabel),
    },
    {
      type: 'select',
      name: 'action',
      label: t('filter.action'),
      placeholder: t('filter.allActions'),
      options: withChosen(facets?.actions ?? [], state.action)
        .filter((name) => !picked.area || actionModule(name) === picked.area)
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
    // Set from an entry's "same action" link, so it is here only to be taken off.
    { type: 'checkbox', name: 'requestId', on: state.requestId, hidden: !state.requestId, label: t('filter.sameAction') },
  ];

  return {
    fields,
    values: { ...state, preset: state.preset === DEFAULT_AUDIT_PRESET ? undefined : state.preset },
    onApply: ({ preset, ...rest }) => {
      const patch: Partial<AuditFilterState> = Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, value ?? '']));
      if (preset !== undefined) patch.preset = isAuditPreset(preset ?? '') ? (preset as AuditFilterState['preset']) : DEFAULT_AUDIT_PRESET;
      onChange(patch);
    },
    onClear,
  };
}
