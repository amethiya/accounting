/**
 * `RAM ENTERPRISES`, `Ram Enterprise`, `RAM ENTP` and `M/S. RAM ENTERPRISE`
 * all give `RAM ENTERPRISE`. Null when nothing usable is left.
 */
export declare function normalisePartyKey(raw: string): string | null;
export declare function vpaKey(vpa: string): string;
export declare function isVpaKey(key: string): boolean;
/** Display name for a new detected party: the first raw name seen, title-cased. */
export declare function titleCase(raw: string): string;
export interface RegisterParty {
    id: string;
    nameKey: string;
    /** The linked Masters party, if any. */
    partyId: string | null;
}
export interface RegisterAlias {
    aliasKey: string;
    statementPartyId: string;
}
export type Resolution = {
    kind: 'none';
} | {
    kind: 'match';
    statementPartyId: string;
    /** 1 for an exact alias hit, the fuzzy score otherwise. */
    score: number;
    aliasKey: string;
    /** True when the match was fuzzy and the key should be remembered as a new alias. */
    newAlias: boolean;
    sampleRaw: string;
} | {
    kind: 'create';
    aliasKey: string;
    displayName: string;
    sampleRaw: string;
};
/**
 * In-memory view of a company's active register for ONE ingest job. The
 * caller mirrors each database insert with `addParty`/`addAlias`, so rows later
 * in the same job resolve against parties created earlier in it.
 */
export declare class PartyResolver {
    private readonly aliasToParty;
    /** Non-VPA alias keys per statement party, the fuzzy candidate pool. */
    private readonly keysByParty;
    constructor(parties: RegisterParty[], aliases: RegisterAlias[]);
    addParty(party: RegisterParty): void;
    addAlias(aliasKey: string, statementPartyId: string): void;
    /**
     * The parser's name wins; the VPA is used only when there is no usable name.
     * A VPA-only row is exact-match only, never fuzzy.
     */
    resolve(counterpartyName: string | null, counterpartyVpa: string | null): Resolution;
    private resolveKey;
    private fuzzyMatch;
}
/**
 * Exact normalised-name index over active Masters parties, for the auto-link
 * of a NEWLY created statement party (T-0402 step 4). There is no fuzzy
 * auto-link: a wrong link would attach rows to a real customer.
 */
export declare class MastersNameIndex {
    private readonly idsByKey;
    constructor(parties: Array<{
        id: string;
        name: string;
        legalName: string | null;
    }>);
    /** The single Masters party id whose name or legal name normalises to `key`, or null (none, or more than one). */
    uniqueMatch(key: string): string | null;
}
