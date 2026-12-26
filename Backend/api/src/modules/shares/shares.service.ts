import {
  GRANDFATHERING_DAY,
  LONG_TERM_MONTHS,
  PROFIT_FIGURE_KEYS,
  type ReasonBody,
  type ScripBody,
  type ScripListQuery,
  type ScripPriceBody,
  type ScripUpdateBody,
  type ScripView,
  type ShareGainRow,
  type ShareGains,
  type ShareHoldings,
  type ShareHoldingsQuery,
  type ShareTradeBody,
  type ShareTradeQuery,
  type ShareTradeView,
  SHARE_PORTFOLIOS,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { changedSale, longTermFrom, replay, type Match, type Replay, type TradeLike } from './shares.compute.js';
import * as repo from './shares.repository.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import {
  assertMayPost,
  assertMayVoid,
  assertRecordVersion,
  auditModule,
  fieldError,
  found,
  insertRow,
  lockOn,
  money,
  nextCode,
  undoVoucher,
  uniqueName,
  updateRow,
  voucherLines,
  type ModuleCtx,
  type PostingLine,
} from '../../common/module-kit.js';
import { financialYearOf } from '../accounting/accounting.rules.js';
import * as accounting from '../accounting/accounting.service.js';
import * as masters from '../masters/masters.service.js';

/**
 * Share accounts. A purchase is carried at what it cost, charges included; a sale takes the oldest shares first and
 * puts the difference into short-term or long-term gain, or into the trading result for a share trader. Securities
 * transaction tax always has an account of its own. Once a sale is matched, nothing may change which shares it took.
 */
const MODULE = 'shares';
const SOURCE = 'share_trade';
accounting.registerVoucherSource(SOURCE, { ownerModule: MODULE });

const missingProfitKey = (ctx: ModuleCtx): string | undefined => PROFIT_FIGURE_KEYS.find((key) => !(ctx.permissions as ReadonlySet<string>).has(key));
const total = (values: Decimal.Value[]): Decimal => values.reduce<Decimal>((s, v) => s.plus(v), new Decimal(0));
const value = (quantity: string, rate: string): Decimal => new Decimal(quantity).times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
const plain = (v: Decimal): string => new Decimal(v.toFixed(4)).toFixed();

export const listScrips = (ctx: ModuleCtx, query: ScripListQuery) => repo.listScrips(ctx, query);
const getScrip = async (ctx: ModuleCtx, id: string): Promise<ScripView> => found(await repo.findScrip(ctx, id));
const scripRow = (b: ScripBody) => ({ name: b.name, symbol: b.symbol, isin: b.isin, kind: b.kind, long_term_months: b.longTermMonths ?? LONG_TERM_MONTHS[b.kind] });

export async function createScrip(ctx: ModuleCtx, body: ScripBody): Promise<ScripView> {
  const id = await uniqueName(body.name, () => insertRow(ctx, 'share_scrips', { ...scripRow(body), created_by: ctx.actor.userId, updated_by: ctx.actor.userId }));
  await auditModule(ctx, AUDIT_ACTIONS.SHARE_SCRIP_SAVED, 'share_scrip', id, { name: body.name });
  return getScrip(ctx, id);
}

export async function updateScrip(ctx: ModuleCtx, id: string, body: ScripUpdateBody): Promise<ScripView> {
  await lockOn(ctx, `shares:${id}`);
  const scrip = await getScrip(ctx, id);
  assertRecordVersion(scrip.version, body.version);
  const row = scripRow(body);
  // The gain of a posted sale was split by this period, so it stays once something was sold.
  if (row.long_term_months !== scrip.longTermMonths && (await repo.hasSales(ctx, id))) throw fieldError('longTermMonths', 'NOT_ALLOWED');
  await uniqueName(body.name, () => updateRow(ctx, 'share_scrips', id, { ...row, status: body.status, updated_by: ctx.actor.userId }));
  await auditModule(ctx, AUDIT_ACTIONS.SHARE_SCRIP_SAVED, 'share_scrip', id, { name: body.name, status: body.status });
  return getScrip(ctx, id);
}

export async function setPrice(ctx: ModuleCtx, id: string, body: ScripPriceBody): Promise<ScripView> {
  const scrip = await getScrip(ctx, id);
  assertRecordVersion(scrip.version, body.version);
  await updateRow(ctx, 'share_scrips', id, { price: body.price, price_date: body.date, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.SHARE_PRICE_SET, 'share_scrip', id, { name: scrip.name, price: body.price, date: body.date });
  return getScrip(ctx, id);
}

// ------------------------------------------------------------------ trades

export const listTrades = (ctx: ModuleCtx, query: ShareTradeQuery) => repo.listTrades(ctx, query);
const getTrade = async (ctx: ModuleCtx, id: string): Promise<ShareTradeView> => found(await repo.findTrade(ctx, id));

/** Where the money goes: the broker's own account, or a bank or cash account. */
async function settlementLedger(ctx: ModuleCtx, b: { brokerId: string | null; moneyLedgerId: string | null }): Promise<string> {
  if (b.moneyLedgerId) {
    if (!(await masters.listCashBankLedgers(ctx.client, ctx.companyId)).some((l) => l.id === b.moneyLedgerId)) throw fieldError('moneyLedgerId', 'NOT_FOUND');
    return b.moneyLedgerId;
  }
  const party = await masters.getParty(ctx.client, ctx.companyId, b.brokerId!);
  if (party.status !== 'active') throw fieldError('brokerId', 'INACTIVE');
  const [target] = await masters.getPartyPostingTargets(ctx.client, ctx.companyId, [party.id]);
  if (!target?.ledgerId) throw new AppError('MASTERS_PARTY_NO_CONTROL_LEDGER');
  if (!target.ledgerActive) throw new AppError('MASTERS_PARTY_CONTROL_LEDGER_INACTIVE');
  return target.ledgerId;
}

/** Refuses a change that would leave a sale without shares, or give an earlier sale other shares than it was posted with. */
async function assertMatching(ctx: ModuleCtx, scrip: ScripView, before: repo.TradeRow[], after: TradeLike[], changedId: string): Promise<Replay> {
  const [was, now] = [replay(before, scrip.longTermMonths), replay(after, scrip.longTermMonths)];
  if (now.short) {
    const later = now.short.saleId === changedId ? undefined : before.find((t) => t.id === now.short!.saleId);
    if (later) throw new AppError('SHARES_LATER_SALE', { code: later.code });
    throw new AppError('SHARES_NOT_ENOUGH', { name: scrip.name, available: plain(now.short.available), date: now.short.date });
  }
  const changed = changedSale(was, now, changedId);
  if (changed) throw new AppError('SHARES_LATER_SALE', { code: before.find((t) => t.id === changed)?.code ?? '' });
  return now;
}

/** Only the accounts a sale needs are made: a company with no long-term sale never sees that account. */
async function gainLines(ctx: ModuleCtx, investment: boolean, matches: Match[]): Promise<PostingLine[]> {
  if (!investment) {
    const { shares_trading_result: result } = await accounting.resolveLedgerDefaults(ctx, ['shares_trading_result']);
    return [{ ledgerId: result.id, amount: total(matches.map((m) => m.gain)).neg() }];
  }
  const lines: PostingLine[] = [];
  for (const [term, key] of [['short', 'shares_gain_short'], ['long', 'shares_gain_long']] as const) {
    const own = matches.filter((m) => m.term === term);
    if (own.length > 0) lines.push({ ledgerId: (await accounting.resolveLedgerDefaults(ctx, [key]))[key].id, amount: total(own.map((m) => m.gain)).neg() });
  }
  return lines;
}

/** What each kind of trade does to the books, money last: debit positive, credit negative. */
async function linesOf(ctx: ModuleCtx, body: ShareTradeBody, matches: Match[]): Promise<PostingLine[]> {
  const investment = body.portfolio === 'investment';
  if (body.kind === 'buy' || body.kind === 'sell') {
    const key = investment ? 'shares_investment' : 'shares_trading';
    const l = await accounting.resolveLedgerDefaults(ctx, [key, 'shares_stt']);
    const holding = { ledgerId: l[key].id, amount: body.kind === 'buy' ? value(body.quantity, body.rate).plus(body.charges) : total(matches.map((m) => m.cost)).neg() };
    const tax = { ledgerId: l.shares_stt.id, amount: body.stt };
    return [holding, ...(body.kind === 'sell' ? await gainLines(ctx, investment, matches) : []), tax];
  }
  if (body.kind === 'intraday') {
    const l = await accounting.resolveLedgerDefaults(ctx, ['shares_intraday_result', 'shares_stt']);
    const result = value(body.quantity, body.sellRate).minus(value(body.quantity, body.rate)).minus(body.charges);
    return [{ ledgerId: l.shares_intraday_result.id, amount: result.neg() }, { ledgerId: l.shares_stt.id, amount: body.stt }];
  }
  if (body.kind === 'dividend') {
    const l = await accounting.resolveLedgerDefaults(ctx, ['dividend_income', 'tds_receivable']);
    return [{ ledgerId: l.dividend_income.id, amount: new Decimal(body.amount).neg() }, { ledgerId: l.tds_receivable.id, amount: body.tds }];
  }
  return [];
}

async function post(ctx: ModuleCtx, id: string, body: ShareTradeBody, scrip: ScripView, matches: Match[]): Promise<string | null> {
  if (!('brokerId' in body)) return null;
  const settlement = await settlementLedger(ctx, body);
  const lines = await linesOf(ctx, body, matches);
  const due = total(lines.map((l) => l.amount)).neg();
  const direct = body.moneyLedgerId !== null && !due.isZero();
  const voucher = await accounting.postVoucher(ctx, {
    type: direct ? (due.gt(0) ? 'receipt' : 'payment') : 'journal',
    date: body.date,
    narration: `Shares, ${body.kind}: ${scrip.name}${'quantity' in body ? ` x ${plain(new Decimal(body.quantity))}` : ''}${body.reference ? ` (${body.reference})` : ''}`,
    lines: voucherLines([...lines, { ledgerId: settlement, amount: due }]),
    source: { module: MODULE, type: SOURCE, id },
  });
  return voucher.id;
}

export async function createTrade(ctx: ModuleCtx, body: ShareTradeBody): Promise<ShareTradeView> {
  const posts = 'brokerId' in body;
  if (posts) await assertMayPost(ctx);
  await lockOn(ctx, `shares:${body.scripId}`);
  const scrip = await getScrip(ctx, body.scripId);
  if (scrip.status !== 'active') throw fieldError('scripId', 'INACTIVE');
  // Makes the account appear, so the value held before can be typed in as its opening balance.
  if (body.kind === 'opening') await accounting.resolveLedgerDefaults(ctx, [body.portfolio === 'investment' ? 'shares_investment' : 'shares_trading']);

  const quantity = 'quantity' in body ? body.quantity : null;
  const rate = 'rate' in body ? body.rate : null;
  const amount = body.kind === 'dividend' ? new Decimal(body.amount) : quantity && rate ? value(quantity, rate) : null;
  const [charges, stt] = 'charges' in body ? [body.charges, body.stt] : ['0', '0'];
  const net = body.kind === 'sell' ? new Decimal(amount ?? 0).minus(charges) : new Decimal(amount ?? 0).plus(charges);
  if (body.kind === 'sell' && net.minus(stt).lte(0)) throw fieldError('charges', 'TOO_LARGE');

  const code = await nextCode(ctx, 'SH');
  const id = await insertRow(ctx, 'share_trades', {
    code,
    scrip_id: scrip.id,
    portfolio: body.portfolio,
    kind: body.kind,
    date: body.date,
    quantity,
    rate,
    sell_rate: body.kind === 'intraday' ? body.sellRate : null,
    split_from: body.kind === 'split' ? body.splitFrom : null,
    split_to: body.kind === 'split' ? body.splitTo : null,
    amount: amount?.toFixed(2) ?? null,
    charges,
    stt,
    tds: body.kind === 'dividend' ? body.tds : '0',
    broker_id: posts ? body.brokerId : null,
    money_ledger_id: posts ? body.moneyLedgerId : null,
    reference: body.reference,
    note: body.note,
    created_by: ctx.actor.userId,
    updated_by: ctx.actor.userId,
  });

  let matches: Match[] = [];
  if (body.kind !== 'intraday' && body.kind !== 'dividend') {
    const after = await repo.listMovements(ctx, { scripId: scrip.id, portfolio: body.portfolio });
    const before = after.filter((t) => t.id !== id);
    if ((body.kind === 'bonus' || body.kind === 'split') && !heldOn(before, body.date)) throw new AppError('SHARES_NOT_ENOUGH', { name: scrip.name, available: '0', date: body.date });
    matches = (await assertMatching(ctx, scrip, before, after, id)).matches.get(id) ?? [];
  }
  const voucherId = await post(ctx, id, body, scrip, matches);
  if (voucherId) await updateRow(ctx, 'share_trades', id, { voucher_id: voucherId });
  // A price from before a split belongs to the old, bigger share.
  if (body.kind === 'split' && scrip.priceDate !== null && scrip.priceDate < body.date) await updateRow(ctx, 'share_scrips', scrip.id, { price: null, price_date: null });
  await auditModule(ctx, AUDIT_ACTIONS.SHARE_TRADE_SAVED, 'share_trade', id, { code, kind: body.kind, scrip: scrip.name, date: body.date, ...(quantity ? { quantity } : {}), ...(amount ? { amount: amount.toFixed(2) } : {}) });
  return getTrade(ctx, id);
}
const heldOn = (trades: TradeLike[], day: string): boolean => replay(trades.filter((t) => t.date < day), 1).lots.length > 0;

export async function undoTrade(ctx: ModuleCtx, id: string, body: ReasonBody): Promise<ShareTradeView> {
  const first = await getTrade(ctx, id);
  await lockOn(ctx, `shares:${first.scrip.id}`);
  const trade = await getTrade(ctx, id);
  assertRecordVersion(trade.version, body.version);
  if (trade.kind !== 'intraday' && trade.kind !== 'dividend') {
    const before = await repo.listMovements(ctx, { scripId: trade.scrip.id, portfolio: trade.portfolio });
    await assertMatching(ctx, await getScrip(ctx, trade.scrip.id), before, before.filter((t) => t.id !== id), id);
  }
  if (trade.voucherId) {
    await assertMayVoid(ctx);
    await undoVoucher(ctx, MODULE, trade.voucherId, body.reason);
  }
  await updateRow(ctx, 'share_trades', id, { voided_at: new Date(), void_reason: body.reason, updated_by: ctx.actor.userId });
  await auditModule(ctx, AUDIT_ACTIONS.SHARE_TRADE_UNDONE, 'share_trade', id, { code: trade.code, kind: trade.kind, scrip: trade.scrip.name, reason: body.reason });
  return trade;
}

// ------------------------------------------------------------------ what is held, what was gained

export async function holdings(ctx: ModuleCtx, q: ShareHoldingsQuery): Promise<ShareHoldings> {
  const profit = missingProfitKey(ctx) === undefined;
  const [scrips, trades] = await Promise.all([repo.listTraded(ctx, q.scripId ?? null), repo.listMovements(ctx, { scripId: q.scripId })]);
  const data: ShareHoldings['data'] = [];
  for (const scrip of scrips) {
    for (const portfolio of SHARE_PORTFOLIOS) {
      const { lots } = replay(trades.filter((t) => t.scripId === scrip.id && t.portfolio === portfolio), scrip.longTermMonths);
      const quantity = total(lots.map((l) => l.quantity));
      if (quantity.isZero()) continue;
      const cost = total(lots.map((l) => l.cost));
      const worth = profit && scrip.price ? value(quantity.toFixed(4), scrip.price) : null;
      data.push({
        scrip,
        portfolio,
        quantity: plain(quantity),
        cost: money(cost),
        averageCost: money(cost.div(quantity)),
        value: worth?.toFixed(2) ?? null,
        gain: worth?.minus(cost).toFixed(2) ?? null,
        lots: lots.map((l) => ({ date: l.date, quantity: plain(l.quantity), cost: money(l.cost), longTermFrom: longTermFrom(l.date, scrip.longTermMonths) })),
      });
    }
  }
  const priced = data.filter((h) => h.value !== null);
  return {
    data,
    totals: {
      cost: money(total(data.map((h) => h.cost))),
      pricedCost: money(total(priced.map((h) => h.cost))),
      value: profit ? money(total(priced.map((h) => h.value!))) : null,
      gain: profit ? money(total(priced.map((h) => h.gain!))) : null,
      withoutPrice: data.filter((h) => h.scrip.price === null).length,
    },
  };
}

export async function gains(ctx: ModuleCtx, fyStart: string | null | undefined): Promise<ShareGains> {
  const missing = missingProfitKey(ctx);
  if (missing) throw new AppError('RBAC_PERMISSION_MISSING', { permission: missing });
  const { date: today } = await accounting.resolveReadDate(ctx, undefined);
  const fy = financialYearOf(fyStart ?? today, await accounting.getFyStartMonth(ctx));
  const [scrips, trades, period] = await Promise.all([repo.listTraded(ctx, null), repo.listMovements(ctx, { upTo: fy.endDate }), repo.periodFigures(ctx, fy.startDate, fy.endDate)]);
  const rows: ShareGainRow[] = [];
  for (const scrip of scrips) {
    for (const portfolio of SHARE_PORTFOLIOS) {
      const own = trades.filter((t) => t.scripId === scrip.id && t.portfolio === portfolio);
      for (const [saleId, matches] of replay(own, scrip.longTermMonths).matches) {
        const code = own.find((t) => t.id === saleId)!.code;
        for (const [i, m] of matches.entries()) {
          if (m.soldOn < fy.startDate) continue;
          rows.push({
            id: `${saleId}:${i}`,
            code,
            scrip: { id: scrip.id, name: scrip.name },
            portfolio,
            boughtOn: m.boughtOn,
            soldOn: m.soldOn,
            quantity: plain(m.quantity),
            proceeds: money(m.proceeds),
            cost: money(m.cost),
            gain: money(m.gain),
            term: m.term,
            grandfathered: portfolio === 'investment' && m.term === 'long' && m.boughtOn < GRANDFATHERING_DAY && (scrip.kind === 'listed' || scrip.kind === 'equity_fund'),
          });
        }
      }
    }
  }
  rows.sort((a, b) => (a.soldOn < b.soldOn ? -1 : a.soldOn > b.soldOn ? 1 : a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  const gainOf = (test: (r: ShareGainRow) => boolean) => money(total(rows.filter(test).map((r) => r.gain)));
  const sumOf = (test: (r: repo.PeriodRow) => boolean, pick: 'result' | 'amount' | 'tds' | 'stt') => money(total(period.filter(test).map((r) => r[pick])));
  return {
    fyStart: fy.startDate,
    fyEnd: fy.endDate,
    rows,
    totals: {
      short: gainOf((r) => r.portfolio === 'investment' && r.term === 'short'),
      long: gainOf((r) => r.portfolio === 'investment' && r.term === 'long'),
      trading: gainOf((r) => r.portfolio === 'trading'),
      intraday: sumOf((r) => r.kind === 'intraday', 'result'),
      dividend: sumOf((r) => r.kind === 'dividend', 'amount'),
      tds: sumOf((r) => r.kind === 'dividend', 'tds'),
      stt: sumOf(() => true, 'stt'),
    },
  };
}
