import type { PermissionActionKey } from '@books/shared';

import { useRolesTranslation } from '../../../shared/i18n/index.js';
import { Button, Checkbox } from '../../../shared/ui/index.js';
import { groupKeys, toggleKey, toggleModule } from '../model/permissions.js';

export interface PermissionPickerProps {
  /** What may be ticked: the person's own rights. Nothing else is shown. */
  available: readonly string[];
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  /** In a CA firm, adding companies also means seeing every client. */
  firm: boolean;
}

/** One row per part of the product, one tick per thing a person can do there. */
export function PermissionPicker({ available, selected, onChange, firm }: PermissionPickerProps) {
  const { t } = useRolesTranslation();
  const allowed = new Set(available);
  return (
    <div className="flex flex-col gap-6">
      {groupKeys(available).map(({ area, modules }) => (
        <section key={area} className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold text-text">{t(`roles:area.${area}`)}</h3>
          <ul className="flex flex-col divide-y divide-border">
            {modules.map((row) => {
              const name = t(`roles:module.${row.module}`);
              const all = row.actions.every((action) => selected.has(`${row.module}.${action}`));
              return (
                <li key={row.module} className="flex flex-col gap-2 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-text">{name}</span>
                    <Button type="button" size="sm" variant="ghost" onClick={() => onChange(toggleModule(selected, row, !all))}>
                      {all ? t('roles:form.clearRow') : t('roles:form.tickRow')}
                      <span className="sr-only"> {name}</span>
                    </Button>
                  </div>
                  <div role="group" aria-label={name} className="flex flex-wrap gap-x-5 gap-y-2">
                    {row.actions.map((action: PermissionActionKey) => (
                      <Checkbox
                        key={action}
                        checked={selected.has(`${row.module}.${action}`)}
                        onChange={(e) => onChange(toggleKey(selected, row.module, action, e.target.checked, allowed))}
                        label={t(`roles:action.${action}`)}
                      />
                    ))}
                  </div>
                  {firm && row.module === 'company' && row.actions.includes('create') ? (
                    <p className="text-xs text-text-muted">{t('roles:form.firmWideHint')}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
