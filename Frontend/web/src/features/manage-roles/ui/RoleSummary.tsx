import { useRolesTranslation } from '../../../shared/i18n/index.js';
import { groupKeys } from '../model/permissions.js';

/** What a role allows, in words: one line per part of the product. */
export function RoleSummary({ permissionKeys }: { permissionKeys: readonly string[] }) {
  const { t } = useRolesTranslation();
  return (
    <div className="flex flex-col gap-5">
      {groupKeys(permissionKeys).map(({ area, modules }) => (
        <section key={area} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-text">{t(`roles:area.${area}`)}</h3>
          <dl className="flex flex-col divide-y divide-border">
            {modules.map(({ module, actions }) => (
              <div key={module} className="grid gap-x-4 py-2 text-sm sm:grid-cols-2">
                <dt className="text-text">{t(`roles:module.${module}`)}</dt>
                <dd className="text-text-muted">{actions.map((action) => t(`roles:action.${action}`)).join(', ')}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
