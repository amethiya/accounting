import type {
  ReferralListQuery, ReferralListResponse, ReferralOverview, ReferralSettingsRequest, ReferralSettingsView, ReferralView,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { findLiveBySubject, setCredit } from './billing.repository.js';
import type { BillingCtx, Subject } from './billing.types.js';
import * as repo from './referrals.repository.js';
import { creditForBill, newReferralCode, shortName } from './referrals.rules.js';
import { asPlatform } from './subscriptions.scope.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { WEBSITE_URL } from '../../config/env.js';
import { escapeLike } from '../../lib/sql.js';
import { recordOnAcrossScopes } from '../audit/audit.service.js';
import { toPaginated } from '../tenancy/tenancy.service.js';

/**
 * Refer and earn (M26). The rules, in one place:
 * - Only customers who buy from the platform take part. A partner's clients are billed by the partner, so the platform has
 *   no bill to take money off; and a partner bringing in its own clients is not a referral.
 * - The new customer's money off is there at once, for its first bill. The one who shared earns when the new customer has
 *   paid a bill with money: a bill paid only with credit does not count.
 * - Credit pays the next bill by itself, after tax, so tax is on the full price.
 *   It is never paid out. A cancelled bill gives its credit back.
 * - The amounts are fixed when the new customer joins. Turning the programme off stops new referrals, not promises made.
 *
 * `takeCredit`, `returnCredit`, `rewardReferrer` and `join` run inside the billing steps, in platform scope.
 */

const isZero = (amount: string): boolean => new Decimal(amount).isZero();

async function audit(ctx: BillingCtx, action: string, entityType: string, entityId: string | null, summary: Record<string, unknown>, subject?: Subject): Promise<void> {
  const companyId = subject?.type === 'company' ? subject.id : null;
  await recordOnAcrossScopes(
    ctx.client,
    { action, scopeType: 'platform', scopeId: null, companyId, entityType, ...(entityId ? { entityId } : {}), summary },
    { ip: ctx.actor.ip, requestId: ctx.actor.requestId, userId: ctx.actor.userId ?? undefined },
  );
}

// ---------------------------------------------------------- steps of other billing work

/** Puts the customer's credit on a new bill and says how much. The caller holds the lock on the billing settings. */
export async function takeCredit(ctx: BillingCtx, owner: Subject, billId: string, total: string): Promise<string> {
  if (ctx.issuer.type !== 'platform') return '0.00';
  const amount = creditForBill((await repo.creditOf(ctx.client, owner)).balance, total);
  if (isZero(amount)) return amount;
  await repo.insertCredit(ctx.client, { owner, kind: 'used_on_bill', amount: new Decimal(amount).negated().toFixed(2), billId });
  await setCredit(ctx.client, billId, amount);
  return amount;
}

/** The bill was cancelled: its credit is free for the next one. */
export async function returnCredit(ctx: BillingCtx, owner: Subject, billId: string, applied: string): Promise<void> {
  if (!isZero(applied)) await repo.insertCredit(ctx.client, { owner, kind: 'bill_cancelled', amount: applied, billId });
}

/** The new customer paid: whoever brought it in gets the reward, once. */
export async function rewardReferrer(ctx: BillingCtx, friend: Subject, billId: string): Promise<void> {
  if (ctx.issuer.type !== 'platform') return;
  const earned = await repo.markEarned(ctx.client, friend, billId);
  if (!earned) return;
  const referrer = await repo.ownerOfCode(ctx.client, earned.code);
  if (referrer && !isZero(earned.referrer_reward)) {
    await repo.insertCredit(ctx.client, { owner: referrer, kind: 'referrer_reward', amount: earned.referrer_reward, referralId: earned.id });
  }
  await audit(ctx, AUDIT_ACTIONS.REFERRAL_EARNED, 'referral', earned.id, { code: earned.code, reward: earned.referrer_reward }, referrer ?? undefined);
}

/** A new customer uses somebody's code. The caller made sure it buys from `ctx.issuer`. */
export async function join(ctx: BillingCtx, friend: Subject, code: string): Promise<void> {
  // First, because a partner's session cannot read the platform's rules.
  if (ctx.issuer.type !== 'platform') throw new AppError('REFERRAL_NOT_AVAILABLE');
  const settings = await repo.getSettings(ctx.client);
  if (!settings.enabled) throw new AppError('REFERRAL_NOT_AVAILABLE');
  const wrong = (reason: 'REFERRAL_CODE_UNKNOWN' | 'REFERRAL_CODE_OWN') => new AppError(reason, undefined, { fieldIssues: { code: [{ code: 'NOT_ALLOWED' }] } });
  const referrer = await repo.ownerOfCode(ctx.client, code);
  if (!referrer) throw wrong('REFERRAL_CODE_UNKNOWN');
  if (await repo.areConnected(ctx.client, friend, referrer)) throw wrong('REFERRAL_CODE_OWN');
  if (await repo.wasReferred(ctx.client, friend)) throw new AppError('REFERRAL_ALREADY_USED');
  if (await repo.hasPaid(ctx.client, friend)) throw new AppError('REFERRAL_NOT_NEW');

  const id = await repo.insertReferral(ctx.client, { code, friend, referrerReward: settings.referrer_reward, friendReward: settings.friend_reward, userId: ctx.actor.userId });
  if (!id) throw new AppError('REFERRAL_ALREADY_USED');
  if (!isZero(settings.friend_reward)) await repo.insertCredit(ctx.client, { owner: friend, kind: 'friend_reward', amount: settings.friend_reward, referralId: id });
  await audit(ctx, AUDIT_ACTIONS.REFERRAL_JOINED, 'referral', id, { code, friendReward: settings.friend_reward, referrerReward: settings.referrer_reward }, friend);
}

// ---------------------------------------------------------------- the customer's page

async function codeFor(ctx: BillingCtx, owner: Subject): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = await repo.findCode(ctx.client, owner);
    if (code) return code;
    await repo.insertCode(ctx.client, owner, newReferralCode());
  }
  throw new Error('could not make a referral code.');
}

async function buysFromPlatform(ctx: BillingCtx, subject: Subject): Promise<boolean> {
  return (await findLiveBySubject(ctx.client, subject))?.issuer_type === 'platform';
}

async function load(ctx: BillingCtx, subject: Subject): Promise<ReferralOverview> {
  const settings = await repo.getSettings(ctx.client);
  const available = settings.enabled && (await buysFromPlatform(ctx, subject));
  const code = available ? await codeFor(ctx, subject) : null;
  const friends = await repo.listByReferrer(ctx.client, subject);
  const credit = await repo.creditOf(ctx.client, subject);
  return {
    available,
    code,
    link: code && WEBSITE_URL ? `${WEBSITE_URL}/contact?ref=${code}` : null,
    referrerReward: settings.referrer_reward,
    friendReward: settings.friend_reward,
    balance: credit.balance,
    earnedTotal: credit.given,
    usedTotal: credit.used,
    friends: friends.map((f) => ({ id: f.id, name: shortName(f.friend_name), status: f.status, reward: f.referrer_reward, joinedOn: f.joined_on })),
    canUseCode: available && !(await repo.wasReferred(ctx.client, subject)) && !(await repo.hasPaid(ctx.client, subject)),
  };
}

/** `subject` is always the caller's own company or partner, never an id from the request. */
export function getOverview(ctx: BillingCtx, subject: Subject): Promise<ReferralOverview> {
  return asPlatform(ctx.client, () => load(ctx, subject));
}

export function useCode(ctx: BillingCtx, subject: Subject, code: string): Promise<ReferralOverview> {
  return asPlatform(ctx.client, async () => {
    if (!(await buysFromPlatform(ctx, subject))) throw new AppError('REFERRAL_NOT_AVAILABLE');
    await join(ctx, subject, code);
    return load(ctx, subject);
  });
}

// --------------------------------------------------------------------- platform staff

const toSettingsView = (row: repo.ReferralSettingsRow): ReferralSettingsView => ({ enabled: row.enabled, referrerReward: row.referrer_reward, friendReward: row.friend_reward, version: row.version });

export async function getSettings(ctx: BillingCtx): Promise<ReferralSettingsView> {
  return toSettingsView(await repo.getSettings(ctx.client));
}

export async function updateSettings(ctx: BillingCtx, body: ReferralSettingsRequest): Promise<ReferralSettingsView> {
  const before = await repo.getSettings(ctx.client, true);
  if (before.version !== body.version) throw new AppError('REFERRAL_SETTINGS_VERSION_CONFLICT');
  await repo.updateSettings(ctx.client, body, ctx.actor.userId);
  const after = await getSettings(ctx);
  await audit(ctx, AUDIT_ACTIONS.REFERRAL_SETTINGS_UPDATED, 'referral_settings', null, { before: toSettingsView(before), after });
  return after;
}

function toView(r: repo.ReferralRow): ReferralView {
  return {
    id: r.id,
    code: r.code,
    referrer: { type: r.referrer_type, id: r.referrer_id, name: r.referrer_name },
    friend: { type: r.friend_type, id: r.friend_id, name: r.friend_name },
    status: r.status,
    referrerReward: r.referrer_reward,
    friendReward: r.friend_reward,
    joinedOn: r.joined_on,
    earnedOn: r.earned_on,
    declineReason: r.decline_reason,
  };
}

export async function list(ctx: BillingCtx, q: ReferralListQuery): Promise<ReferralListResponse> {
  const { rows, total } = await repo.list(ctx.client, { status: q.status ?? null, search: q.search ? `%${escapeLike(q.search)}%` : null, page: q.page, pageSize: q.pageSize });
  const { joined, earned, given, used } = await repo.programmeTotals(ctx.client);
  return { ...toPaginated(rows.map(toView), total, q.page, q.pageSize), totals: { joined, earned, given, used } };
}

/** Staff think a referral is not genuine: the one who shared gets nothing. What the new customer was given stays. */
export async function decline(ctx: BillingCtx, id: string, reason: string): Promise<ReferralView> {
  const row = await repo.find(ctx.client, id);
  if (!row) throw new AppError('REFERRAL_NOT_FOUND');
  if (!(await repo.decline(ctx.client, id, reason, ctx.actor.userId))) throw new AppError('REFERRAL_STATE_INVALID');
  await audit(ctx, AUDIT_ACTIONS.REFERRAL_DECLINED, 'referral', id, { code: row.code, reason });
  return toView((await repo.find(ctx.client, id))!);
}
