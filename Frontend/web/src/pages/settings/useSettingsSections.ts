import { useCompanySettings } from '../../entities/company-settings/index.js';
import { useReferral } from '../../entities/referral/index.js';
import { useActingContext } from '../../shared/hooks/useActingContext.js';
import { usePermission } from '../../shared/hooks/usePermission.js';

export type SettingsSectionKey = 'company' | 'users' | 'roles' | 'access' | 'documents' | 'entryRules' | 'printing' | 'review' | 'approvals' | 'numbering' | 'features' | 'inventory' | 'language' | 'billing' | 'refer' | 'audit';

export interface SettingsSection {
  path: string;
  key: SettingsSectionKey;
  show: boolean;
}

/** Which Settings sections this session may open, in order: the first is where `/settings` lands. */
export function useSettingsSections(): readonly SettingsSection[] {
  const { via } = useActingContext();
  const canCompany = usePermission('company.view');
  const canUsers = usePermission('users.view');
  const canRoles = usePermission('roles.view');
  const canSettings = usePermission('settings.view');
  const canInventory = usePermission('inventory.view');
  const canAudit = usePermission('audit.view');
  const clientSide = via?.scopeType === 'company' || via?.scopeType === 'platform';
  // D1: Features is hidden while no feature is available (the server lists available ones only).
  const settings = useCompanySettings();
  const hasFeatures = (settings.data?.features.length ?? 0) > 0;
  // T-1207 D6: the valuation section needs the inventory feature on (when the settings are readable, else the server decides).
  const inventoryOn = settings.data ? settings.data.features.some((f) => f.key === 'inventory' && f.enabled) : true;
  // Only while the offer is open to this customer, or it still has something from it.
  const referral = useReferral().query.data;
  const hasReferral = referral !== undefined && (referral.available || referral.friends.length > 0 || Number(referral.earnedTotal) > 0);
  return [
    { path: '/settings/company', key: 'company', show: canCompany },
    { path: '/settings/users', key: 'users', show: canUsers && clientSide },
    { path: '/settings/roles', key: 'roles', show: canRoles && clientSide },
    { path: '/settings/access', key: 'access', show: canUsers && clientSide },
    { path: '/settings/documents', key: 'documents', show: canSettings },
    { path: '/settings/entry-rules', key: 'entryRules', show: canSettings },
    { path: '/settings/printing', key: 'printing', show: canSettings },
    { path: '/settings/review', key: 'review', show: canSettings },
    { path: '/settings/approval-rules', key: 'approvals', show: canSettings },
    { path: '/settings/numbering', key: 'numbering', show: canSettings },
    { path: '/settings/features', key: 'features', show: canSettings && hasFeatures },
    { path: '/settings/inventory', key: 'inventory', show: canInventory && inventoryOn },
    { path: '/settings/language', key: 'language', show: canSettings },
    // A firm working in the client's books neither sees nor picks what the client pays for.
    { path: '/settings/billing', key: 'billing', show: canSettings && clientSide },
    { path: '/settings/refer', key: 'refer', show: canSettings && clientSide && hasReferral },
    { path: '/settings/audit', key: 'audit', show: canAudit },
  ];
}
