import { PartiesPageBase } from './PartiesPageBase.js';

/** `GET /masters/parties?type=customer` — also returns `both` parties (T-0311 WP-E1). */
export function CustomersPage() {
  return <PartiesPageBase partyType="customer" />;
}
