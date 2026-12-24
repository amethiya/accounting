import { useUsersTranslation } from '../../../shared/i18n/index.js';
import { StatusChip } from '../../../shared/ui/index.js';

const VISIBLE = 3;

/** Up to three role names, then "+N" with the rest in its tooltip. Role names are data, not translated. */
export function RoleChips({ names }: { names: readonly string[] }) {
  const { t } = useUsersTranslation();
  if (names.length === 0) return <span className="text-text-muted">{t('users:roles.none')}</span>;
  const shown = names.slice(0, VISIBLE);
  const hidden = names.slice(VISIBLE);
  return (
    <span className="flex flex-wrap items-center gap-1">
      {shown.map((name) => (
        <StatusChip key={name} tone="primary" dot={false} className="whitespace-nowrap">
          {name}
        </StatusChip>
      ))}
      {hidden.length > 0 ? (
        <StatusChip tone="neutral" dot={false} title={hidden.join(', ')}>
          {t('users:roles.more', { n: hidden.length })}
        </StatusChip>
      ) : null}
    </span>
  );
}
