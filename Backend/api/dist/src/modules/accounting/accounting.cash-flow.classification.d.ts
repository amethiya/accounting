import type { SystemGroupKey } from '../../db/seeds/masters-defaults.js';
/**
 * T-1705 D1/D2: the ONE place that maps a Masters system group to a cash-flow section. Built on big decision #48
 * (Q-RPT-03 A, status built-on-recommendation). No other file names a group key for the cash flow.
 *
 *  - Q-RPT-03 B (Bank OD / CC counts as financing, not cash): change `bank_od_cc` to 'financing'.
 *  - Q-RPT-03 C (the PO's own mapping): edit the table below, or replace it with a per-company lookup here.
 *
 * `SystemGroupKey` is the typed key, so a new system group fails typecheck until it is classified. The declaration
 * order is the display order of the lines inside a section (D9).
 */
export type CashFlowBucket = 'cash' | 'operating' | 'investing' | 'financing' | 'profit_and_loss';
export declare const CASH_FLOW_CLASSIFICATION: Record<SystemGroupKey, CashFlowBucket>;
/** A ledger whose group chain has no system key (a user-created primary group) falls back by nature (D3). */
export declare const CASH_FLOW_USER_GROUP_FALLBACK: Record<'asset' | 'liability', CashFlowBucket>;
export declare const CASH_FLOW_CLASSIFICATION_VERSION = "Q-RPT-03-A";
/** Display position of a system group inside its section (declaration order above). */
export declare const CASH_FLOW_GROUP_ORDER: readonly string[];
