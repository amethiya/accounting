import type { PoolClient } from 'pg';
import type { RuleRow } from './gst.types.js';
export declare function listAllRules(client: PoolClient): Promise<RuleRow[]>;
/** The value of every key in force on `asOf` (greatest effective_from <= asOf). */
export declare function resolveAll(client: PoolClient, asOf: string): Promise<{
    key: string;
    value: string;
}[]>;
export declare function findRuleAsOf(client: PoolClient, key: string, asOf: string): Promise<string | null>;
export declare function ruleExists(client: PoolClient, key: string, effectiveFrom: string): Promise<boolean>;
export declare function insertRule(client: PoolClient, input: {
    key: string;
    effectiveFrom: string;
    value: string;
    note: string;
    userId: string;
}): Promise<void>;
export declare function listUqcCodes(client: PoolClient): Promise<{
    code: string;
    description: string;
    kind: 'quantity' | 'other';
}[]>;
