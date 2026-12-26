import type { ScripListQuery, ScripView, SharePortfolio, ShareTradeKind, ShareTradeQuery, ShareTradeView } from '@books/shared';

import type { TradeLike } from './shares.compute.js';
import { likeTerm, many, one, pageQuery, type ModuleCtx } from '../../common/module-kit.js';

/** Share data access. Every query filters `company_id`. Broker names are read for display only. */
type Db = Pick<ModuleCtx, 'client' | 'companyId'>;

const SCRIP = `s.id, s.name, s.symbol, s.isin, s.kind, s.long_term_months AS "longTermMonths", trim_scale(s.price)::text AS price, s.price_date::text AS "priceDate", s.status, s.version`;

export const listScrips = (db: Db, q: ScripListQuery) =>
  pageQuery<ScripView & { total_rows?: string }, ScripView>(
    db,
    q,
    `SELECT ${SCRIP}, count(*) OVER ()::text AS total_rows FROM share_scrips s
      WHERE s.company_id = $1 AND ($2 = 'all' OR s.status = $2) AND ($3::text IS NULL OR s.name ILIKE $3 OR s.symbol ILIKE $3 OR s.isin ILIKE $3) ORDER BY lower(s.name)`,
    [db.companyId, q.status, likeTerm(q.search)],
    ({ total_rows: _total, ...r }) => r,
  );
export const findScrip = (db: Db, id: string) => one<ScripView>(db, `SELECT ${SCRIP} FROM share_scrips s WHERE s.company_id = $1 AND s.id = $2`, [db.companyId, id]);
/** Scrips with at least one trade that counts, or just the one asked for. */
export const listTraded = (db: Db, id: string | null) =>
  many<ScripView>(
    db,
    `SELECT ${SCRIP} FROM share_scrips s WHERE s.company_id = $1 AND ($2::uuid IS NULL OR s.id = $2)
        AND EXISTS (SELECT 1 FROM share_trades t WHERE t.company_id = s.company_id AND t.scrip_id = s.id AND t.voided_at IS NULL) ORDER BY lower(s.name)`,
    [db.companyId, id],
  );
export async function hasSales(db: Db, scripId: string): Promise<boolean> {
  return (await one<{ yes: boolean }>(db, `SELECT EXISTS (SELECT 1 FROM share_trades WHERE company_id = $1 AND scrip_id = $2 AND kind = 'sell' AND voided_at IS NULL) AS yes`, [db.companyId, scripId]))!.yes;
}

export interface TradeRow extends TradeLike {
  scripId: string;
  code: string;
}
/** Every trade that moves shares, for one scrip or all: a purchase with its cost, a sale with what it brought in. */
export const listMovements = (db: Db, q: { scripId?: string | undefined; portfolio?: SharePortfolio | undefined; upTo?: string | undefined }) =>
  many<TradeRow>(
    db,
    `SELECT t.id, t.seq::float8 AS seq, t.code, t.scrip_id AS "scripId", t.kind, t.portfolio, t.date::text AS date, t.quantity::text AS quantity, t.split_from AS "splitFrom", t.split_to AS "splitTo",
            CASE t.kind WHEN 'sell' THEN t.amount - t.charges ELSE COALESCE(t.amount, 0) + t.charges END::text AS total
       FROM share_trades t
      WHERE t.company_id = $1 AND t.voided_at IS NULL AND t.kind IN ('opening', 'buy', 'sell', 'bonus', 'split')
        AND ($2::uuid IS NULL OR t.scrip_id = $2) AND ($3::text IS NULL OR t.portfolio = $3) AND ($4::date IS NULL OR t.date <= $4)`,
    [db.companyId, q.scripId ?? null, q.portfolio ?? null, q.upTo ?? null],
  );

const TRADE = `t.id, t.code, t.kind, t.portfolio, t.date::text AS date, json_build_object('id', s.id, 'name', s.name) AS scrip, trim_scale(t.quantity)::text AS quantity, trim_scale(t.rate)::text AS rate,
  trim_scale(t.sell_rate)::text AS "sellRate", t.split_from AS "splitFrom", t.split_to AS "splitTo", t.amount::text AS amount, t.charges::text AS charges, t.stt::text AS stt, t.tds::text AS tds,
  CASE WHEN p.id IS NULL THEN NULL ELSE json_build_object('id', p.id, 'name', p.name) END AS broker, t.reference, t.note, t.voucher_id AS "voucherId", t.version`;
const TRADE_FROM = `FROM share_trades t JOIN share_scrips s ON s.company_id = t.company_id AND s.id = t.scrip_id LEFT JOIN parties p ON p.company_id = t.company_id AND p.id = t.broker_id
  WHERE t.company_id = $1 AND t.voided_at IS NULL`;
export const listTrades = (db: Db, q: ShareTradeQuery) =>
  pageQuery<ShareTradeView & { total_rows?: string }, ShareTradeView>(
    db,
    q,
    `SELECT ${TRADE}, count(*) OVER ()::text AS total_rows ${TRADE_FROM} AND ($2::uuid IS NULL OR t.scrip_id = $2) AND ($3::text IS NULL OR t.kind = $3) AND ($4::text IS NULL OR t.portfolio = $4)
        AND ($5::text IS NULL OR t.code ILIKE $5 OR t.reference ILIKE $5 OR s.name ILIKE $5 OR s.symbol ILIKE $5) ORDER BY t.date DESC, t.seq DESC`,
    [db.companyId, q.scripId ?? null, q.kind ?? null, q.portfolio ?? null, likeTerm(q.search)],
    ({ total_rows: _total, ...r }) => r,
  );
export const findTrade = (db: Db, id: string) => one<ShareTradeView>(db, `SELECT ${TRADE} ${TRADE_FROM} AND t.id = $2`, [db.companyId, id]);

export interface PeriodRow {
  kind: ShareTradeKind;
  portfolio: SharePortfolio;
  /** For an intraday trade: sale value less purchase value and charges. */
  result: string;
  amount: string;
  tds: string;
  stt: string;
}
export const periodFigures = (db: Db, from: string, to: string) =>
  many<PeriodRow>(
    db,
    `SELECT kind, portfolio, COALESCE(sum(CASE WHEN kind = 'intraday' THEN round(quantity * sell_rate, 2) - amount - charges ELSE 0 END), 0)::text AS result,
            COALESCE(sum(amount), 0)::text AS amount, sum(tds)::text AS tds, sum(stt)::text AS stt
       FROM share_trades WHERE company_id = $1 AND voided_at IS NULL AND date BETWEEN $2::date AND $3::date GROUP BY kind, portfolio`,
    [db.companyId, from, to],
  );
