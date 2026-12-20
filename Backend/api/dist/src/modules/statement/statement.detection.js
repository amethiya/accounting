import { STATEMENT_FUZZY_MIN_KEY_LENGTH, STATEMENT_FUZZY_THRESHOLD, } from '../../config/constants.js';
import { similarity } from '../../lib/fuzzy.js';
/**
 * Party-key normalisation and register matching (T-0402 *Algorithms*).
 *
 * Pure: no database, no I/O. The ingest service loads the company's active
 * statement parties and aliases once per job, asks this file what each row
 * resolves to, and does every write itself. Detection is a SUGGESTION — it
 * never assigns a row to a party (that is a human action, T-0403). An
 * ambiguous name must never merge silently.
 */
const VPA_PREFIX = 'vpa:';
const LEADING_TITLE = /^(?:M\/S\.?|MRS|MR|MISS|MS|SHRI|SRI|SMT)(?=[^A-Z0-9]|$)\.?/;
const TOKEN_CANON = {
    ENTERPRISES: 'ENTERPRISE',
    ENTERPRISE: 'ENTERPRISE',
    ENTP: 'ENTERPRISE',
    ENTPR: 'ENTERPRISE',
    ENTPRS: 'ENTERPRISE',
    ENT: 'ENTERPRISE',
    TRADERS: 'TRADER',
    TRADER: 'TRADER',
    TRDRS: 'TRADER',
    INDUSTRIES: 'INDUSTRY',
    INDS: 'INDUSTRY',
    IND: 'INDUSTRY',
    AGENCIES: 'AGENCY',
    AGENCY: 'AGENCY',
    AGNCY: 'AGENCY',
    BROTHERS: 'BROTHER',
    BROS: 'BROTHER',
    SERVICES: 'SERVICE',
    SVCS: 'SERVICE',
    SOLUTIONS: 'SOLUTION',
    ASSOCIATES: 'ASSOCIATE',
    ASSOC: 'ASSOCIATE',
    CORPORATION: 'CORP',
    PRIVATE: 'PVT',
    LIMITED: 'LTD',
};
/** Trailing legal suffixes dropped one token at a time (covers `PVT LTD`, `PVT`, `LTD`, ...). */
const LEGAL_SUFFIXES = new Set(['PVT', 'LTD', 'LLP', 'CO', 'COMPANY', 'CORP', 'INC']);
/**
 * `RAM ENTERPRISES`, `Ram Enterprise`, `RAM ENTP` and `M/S. RAM ENTERPRISE`
 * all give `RAM ENTERPRISE`. Null when nothing usable is left.
 */
export function normalisePartyKey(raw) {
    let text = raw
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .toUpperCase()
        .replace(/&/g, ' AND ')
        .trim();
    text = text.replace(LEADING_TITLE, ' ');
    text = text.replace(/[^A-Z0-9]+/g, ' ').trim();
    if (text === '')
        return null;
    const tokens = text.split(' ').map((token) => TOKEN_CANON[token] ?? token);
    while (tokens.length > 0 && LEGAL_SUFFIXES.has(tokens[tokens.length - 1])) {
        tokens.pop();
    }
    const kept = tokens.filter((token) => !/^\d+$/.test(token));
    return kept.length === 0 ? null : kept.join(' ');
}
export function vpaKey(vpa) {
    return `${VPA_PREFIX}${vpa.trim().toLowerCase()}`;
}
export function isVpaKey(key) {
    return key.startsWith(VPA_PREFIX);
}
/** Display name for a new detected party: the first raw name seen, title-cased. */
export function titleCase(raw) {
    return raw
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase()
        .replace(/(^|[\s(/&.-])(\p{L})/gu, (_match, lead, letter) => `${lead}${letter.toUpperCase()}`);
}
function firstToken(key) {
    const space = key.indexOf(' ');
    return space === -1 ? key : key.slice(0, space);
}
/** Bank truncation: one key is a prefix of the other and the shorter one is long enough to mean something. */
function isTruncationPrefix(a, b) {
    const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
    return shorter.length >= STATEMENT_FUZZY_MIN_KEY_LENGTH && longer.startsWith(shorter);
}
const TRUNCATION_SCORE = 0.92;
const TIE_MARGIN = 0.02;
/**
 * In-memory view of a company's active register for ONE ingest job. The
 * caller mirrors each database insert with `addParty`/`addAlias`, so rows later
 * in the same job resolve against parties created earlier in it.
 */
export class PartyResolver {
    aliasToParty = new Map();
    /** Non-VPA alias keys per statement party, the fuzzy candidate pool. */
    keysByParty = new Map();
    constructor(parties, aliases) {
        for (const party of parties) {
            this.addAlias(party.nameKey, party.id);
        }
        for (const alias of aliases) {
            this.addAlias(alias.aliasKey, alias.statementPartyId);
        }
    }
    addParty(party) {
        this.addAlias(party.nameKey, party.id);
    }
    addAlias(aliasKey, statementPartyId) {
        this.aliasToParty.set(aliasKey, statementPartyId);
        if (!isVpaKey(aliasKey)) {
            const keys = this.keysByParty.get(statementPartyId) ?? new Set();
            keys.add(aliasKey);
            this.keysByParty.set(statementPartyId, keys);
        }
    }
    /**
     * The parser's name wins; the VPA is used only when there is no usable name.
     * A VPA-only row is exact-match only, never fuzzy.
     */
    resolve(counterpartyName, counterpartyVpa) {
        const nameKey = counterpartyName === null ? null : normalisePartyKey(counterpartyName);
        if (nameKey !== null && counterpartyName !== null) {
            return this.resolveKey(nameKey, counterpartyName, true);
        }
        if (counterpartyVpa !== null) {
            const key = vpaKey(counterpartyVpa);
            return this.resolveKey(key, counterpartyVpa.trim().toLowerCase(), false);
        }
        return { kind: 'none' };
    }
    resolveKey(key, sampleRaw, allowFuzzy) {
        const exact = this.aliasToParty.get(key);
        if (exact !== undefined) {
            return { kind: 'match', statementPartyId: exact, score: 1, aliasKey: key, newAlias: false, sampleRaw };
        }
        if (allowFuzzy && key.length >= STATEMENT_FUZZY_MIN_KEY_LENGTH) {
            const fuzzy = this.fuzzyMatch(key);
            if (fuzzy === 'ambiguous') {
                // Two register parties are equally plausible: create nothing that merges, keep them apart.
                return { kind: 'create', aliasKey: key, displayName: titleCase(sampleRaw), sampleRaw };
            }
            if (fuzzy !== null) {
                return {
                    kind: 'match',
                    statementPartyId: fuzzy.statementPartyId,
                    score: fuzzy.score,
                    aliasKey: key,
                    newAlias: true,
                    sampleRaw,
                };
            }
        }
        const displayName = isVpaKey(key) ? sampleRaw : titleCase(sampleRaw);
        return { kind: 'create', aliasKey: key, displayName, sampleRaw };
    }
    fuzzyMatch(key) {
        const head = firstToken(key);
        const scored = [];
        for (const [statementPartyId, keys] of this.keysByParty) {
            let best = 0;
            for (const candidate of keys) {
                if (firstToken(candidate) !== head)
                    continue;
                const sim = similarity(key, candidate);
                let score = 0;
                if (sim >= STATEMENT_FUZZY_THRESHOLD)
                    score = sim;
                if (isTruncationPrefix(key, candidate))
                    score = Math.max(score, TRUNCATION_SCORE);
                if (score > best)
                    best = score;
            }
            if (best > 0)
                scored.push({ statementPartyId, score: best });
        }
        if (scored.length === 0)
            return null;
        scored.sort((a, b) => b.score - a.score);
        const top = scored[0];
        const second = scored[1];
        if (second !== undefined && top.score - second.score < TIE_MARGIN)
            return 'ambiguous';
        return top;
    }
}
/**
 * Exact normalised-name index over active Masters parties, for the auto-link
 * of a NEWLY created statement party (T-0402 step 4). There is no fuzzy
 * auto-link: a wrong link would attach rows to a real customer.
 */
export class MastersNameIndex {
    idsByKey = new Map();
    constructor(parties) {
        for (const party of parties) {
            for (const label of [party.name, party.legalName]) {
                if (label === null)
                    continue;
                const key = normalisePartyKey(label);
                if (key === null)
                    continue;
                const ids = this.idsByKey.get(key) ?? new Set();
                ids.add(party.id);
                this.idsByKey.set(key, ids);
            }
        }
    }
    /** The single Masters party id whose name or legal name normalises to `key`, or null (none, or more than one). */
    uniqueMatch(key) {
        const ids = this.idsByKey.get(key);
        if (ids === undefined || ids.size !== 1)
            return null;
        return [...ids][0];
    }
}
//# sourceMappingURL=statement.detection.js.map