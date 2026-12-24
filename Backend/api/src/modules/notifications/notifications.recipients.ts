import type { ClientRequestSide } from '@books/shared';

import type { CompanyPerson } from '../tenancy/tenancy.service.js';

/**
 * T-2601 - who is told. Pure functions over the people who can open the company's books, so an alert can never reach
 * someone without access. In a firm, the staff put on the client are told; the firm-wide people (owners) are told only
 * when no staff member on that client can do the job, so an owner of 500 clients is not told everything twice.
 */

export function clientSide(people: CompanyPerson[]): CompanyPerson[] {
  return people.filter((p) => p.via.scopeType === 'company');
}

export function firmSide(people: CompanyPerson[], firmId?: string): CompanyPerson[] {
  return people.filter((p) => p.via.scopeType === 'ca_firm' && (firmId === undefined || p.via.scopeId === firmId));
}

/** Staff on this client when any qualify, otherwise the firm-wide people. */
export function preferAssigned(firmPeople: CompanyPerson[]): CompanyPerson[] {
  const assigned = firmPeople.filter((p) => p.assigned);
  return assigned.length > 0 ? assigned : firmPeople;
}

export const holding = (people: CompanyPerson[], ...keys: string[]): CompanyPerson[] => people.filter((p) => keys.every((k) => p.keys.has(k)));

/**
 * Who should review a submitted document. `practiceFirmId` is set when the document goes to the managing firm; otherwise
 * the company reviews its own, falling back to its firms when nobody else there may approve. The maker is never told.
 */
export function reviewersOf(people: CompanyPerson[], module: string, makers: readonly (string | null)[], practiceFirmId: string | null): CompanyPerson[] {
  const able = holding(people, `${module}.approve`).filter((p) => !makers.includes(p.userId));
  if (practiceFirmId !== null) return preferAssigned(firmSide(able, practiceFirmId));
  const own = clientSide(able);
  return own.length > 0 ? own : preferAssigned(firmSide(able));
}

/** The side that should look at a request. `may` applies the request's own visibility rule. */
export function requestAudience(people: CompanyPerson[], side: ClientRequestSide, firmId: string, may: (p: CompanyPerson) => boolean): CompanyPerson[] {
  const able = people.filter(may);
  return side === 'client' ? clientSide(able) : preferAssigned(firmSide(able, firmId));
}

/** Who works on one job for a company: its own people and the firm's staff put on it, else the firm-wide people. */
export function workersOn(people: CompanyPerson[], ...keys: string[]): CompanyPerson[] {
  const able = holding(people, ...keys);
  const near = [...clientSide(able), ...firmSide(able).filter((p) => p.assigned)];
  return near.length > 0 ? near : firmSide(able);
}
