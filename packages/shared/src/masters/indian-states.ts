/**
 * The Indian GST state/UT code list (T-0311/WP-A/D7) — the party form's
 * `stateCode` picker offers exactly these, which is STRICTER than the
 * backend (`stateCodeShape` in `common.ts`/`parties.ts` still only checks
 * `^\d{2}$`). A stored code outside this list (e.g. a future import) must
 * still display and stay selected — the UI never rejects a value the API
 * accepted; this list only bounds what a human can newly TYPE/PICK.
 *
 * India currently has 28 states + 8 union territories = 36 GST-registered
 * territories, each with exactly one current numeric code. The commonly
 * published "01–38" GST state-code table (as reproduced by, e.g., GSTN/tax
 * software references) actually lists 38 rows because it retains two
 * superseded/legacy entries alongside their replacements:
 *
 * - `25` "Daman and Diu" — merged into `26` "Dadra and Nagar Haveli and
 *   Daman and Diu" in 2020. Excluded here (open question #43).
 * - `28` "Andhra Pradesh (before division)" — superseded by `37` "Andhra
 *   Pradesh" after the 2014 Telangana bifurcation. NOT named individually
 *   in the ticket's D7 exclusion list (only 96/97/99/25 are), but keeping
 *   both `28` and `37` would produce 37 entries, not the ticket's stated
 *   36 — and a picker offering two "Andhra Pradesh" rows is the same
 *   invented-ambiguity problem D7 is guarding against. Excluded here too,
 *   flagged as an addendum to open question #43 rather than assumed
 *   silently (HANDOFF §9.9 — no invented tax data, judgement calls are
 *   logged).
 *
 * T-1301 D6 (Q-GST-09 A) adds the three special (non-state) codes `96`
 * (Foreign Country), `97` (Other Territory) and `99` (Centre Jurisdiction),
 * `kind: 'special'`, and a `kind` on every entry: `ut` = a union territory
 * without a legislature (its state-tax half is labelled UTGST on documents),
 * `ut_legislature` = a UT with a legislature (labelled SGST), `state`,
 * `special`. The list is 39 entries (36 + 96, 97, 99); 25 and 28 stay excluded.
 *
 * Which codes a picker offers:
 *   - `COMPANY_STATES`  (no special codes): the company's or practice client's own state;
 *   - `PARTY_STATES`    (all but 99): a party's state; 96 and 97 mark an export customer;
 *   - `PLACE_OF_SUPPLY_CODES`: every state and UT plus 96 and 97. 99 is never a
 *     valid place of supply.
 *
 * Sorted by `code` (ascending, as the two-digit STRING sorts). Do not
 * re-order — a test asserts this ordering.
 */
export type IndianStateKind = 'state' | 'ut_legislature' | 'ut' | 'special';

export interface IndianState {
  readonly code: string;
  readonly name: string;
  readonly kind: IndianStateKind;
}

export const INDIAN_STATES: ReadonlyArray<IndianState> = [
  { code: '01', name: 'Jammu and Kashmir', kind: 'ut_legislature' },
  { code: '02', name: 'Himachal Pradesh', kind: 'state' },
  { code: '03', name: 'Punjab', kind: 'state' },
  { code: '04', name: 'Chandigarh', kind: 'ut' },
  { code: '05', name: 'Uttarakhand', kind: 'state' },
  { code: '06', name: 'Haryana', kind: 'state' },
  { code: '07', name: 'Delhi', kind: 'ut_legislature' },
  { code: '08', name: 'Rajasthan', kind: 'state' },
  { code: '09', name: 'Uttar Pradesh', kind: 'state' },
  { code: '10', name: 'Bihar', kind: 'state' },
  { code: '11', name: 'Sikkim', kind: 'state' },
  { code: '12', name: 'Arunachal Pradesh', kind: 'state' },
  { code: '13', name: 'Nagaland', kind: 'state' },
  { code: '14', name: 'Manipur', kind: 'state' },
  { code: '15', name: 'Mizoram', kind: 'state' },
  { code: '16', name: 'Tripura', kind: 'state' },
  { code: '17', name: 'Meghalaya', kind: 'state' },
  { code: '18', name: 'Assam', kind: 'state' },
  { code: '19', name: 'West Bengal', kind: 'state' },
  { code: '20', name: 'Jharkhand', kind: 'state' },
  { code: '21', name: 'Odisha', kind: 'state' },
  { code: '22', name: 'Chhattisgarh', kind: 'state' },
  { code: '23', name: 'Madhya Pradesh', kind: 'state' },
  { code: '24', name: 'Gujarat', kind: 'state' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu', kind: 'ut' },
  { code: '27', name: 'Maharashtra', kind: 'state' },
  { code: '29', name: 'Karnataka', kind: 'state' },
  { code: '30', name: 'Goa', kind: 'state' },
  { code: '31', name: 'Lakshadweep', kind: 'ut' },
  { code: '32', name: 'Kerala', kind: 'state' },
  { code: '33', name: 'Tamil Nadu', kind: 'state' },
  { code: '34', name: 'Puducherry', kind: 'ut_legislature' },
  { code: '35', name: 'Andaman and Nicobar Islands', kind: 'ut' },
  { code: '36', name: 'Telangana', kind: 'state' },
  { code: '37', name: 'Andhra Pradesh', kind: 'state' },
  { code: '38', name: 'Ladakh', kind: 'ut' },
  { code: '96', name: 'Foreign Country', kind: 'special' },
  { code: '97', name: 'Other Territory', kind: 'special' },
  { code: '99', name: 'Centre Jurisdiction', kind: 'special' },
];

/** The company's own state (and a practice client's): states and UTs only. */
export const COMPANY_STATES: ReadonlyArray<IndianState> = INDIAN_STATES.filter((s) => s.kind !== 'special');

/** A party's state: everything except 99. 96 (foreign) and 97 (other territory) mark an export customer. */
export const PARTY_STATES: ReadonlyArray<IndianState> = INDIAN_STATES.filter((s) => s.code !== '99');

/** Valid places of supply (Q-GST-09 A): every state and UT, plus 96 and 97. 99 is not valid. */
export const PLACE_OF_SUPPLY_CODES: ReadonlyArray<string> = PARTY_STATES.map((s) => s.code);

/** Every code a GSTIN may start with: today's list, and 25 (Daman and Diu) and 28 (undivided Andhra Pradesh), which older numbers still carry. */
export const GST_STATE_CODES: ReadonlySet<string> = new Set([...INDIAN_STATES.map((s) => s.code), '25', '28']);

/** The code of a customer or supplier outside India. */
export const FOREIGN_STATE_CODE = '96';

export function stateKindOf(code: string): IndianStateKind | undefined {
  return INDIAN_STATES.find((s) => s.code === code)?.kind;
}
