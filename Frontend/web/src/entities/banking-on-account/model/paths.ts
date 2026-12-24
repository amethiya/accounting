/** `/banking/on-account` (T-4213 D1): money received or paid that is not matched to an invoice or bill yet. */
export const BANKING_ON_ACCOUNT_PATH = "/banking/on-account";

/** The page with a party already filtered (the Match it links of the payments panel and the entry form). */
export const onAccountForPartyPath = (partyId: string): string =>
  `${BANKING_ON_ACCOUNT_PATH}?${new URLSearchParams({ partyId }).toString()}`;
