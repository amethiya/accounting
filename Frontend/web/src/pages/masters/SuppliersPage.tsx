import { PartiesPageBase } from './PartiesPageBase.js';

/** `GET /masters/parties?type=supplier` — also returns `both` parties (T-0311 WP-E1). */
export function SuppliersPage() {
  return <PartiesPageBase partyType="supplier" />;
}
