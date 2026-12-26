import {
  COMPANY_FEATURES,
  REVIEW_DOCUMENT_TYPES,
  findCompanyFeature,
  findReviewDocumentType,
  ENTRY_RULE_TYPES,
  resolveEntryRules,
  type DocumentDefaultsResponse,
  type DocumentDefaultsView,
  type EntryRuleKey,
  type EntryRuleType,
  type EntryRules,
  type FeatureView,
  DEFAULT_PRINT_DESIGN,
  printDesign,
  type PrintDesign,
  type PrintView,
  type PutDocumentDefaultsBody,
  type PutEntryRulesBody,
  type PutFeaturesBody,
  type PutGeneralBody,
  type PutPrintBody,
  type PutReviewPolicyBody,
  type ReviewDocumentTypeDef,
  type ReviewResolution,
  type SettingsView,
  type ValidationCode,
} from '@books/shared';
import type { PoolClient } from 'pg';

import * as repo from './settings.repository.js';
import type { OverrideRow, SettingsCtx, SettingsRow, ToggleRow } from './settings.types.js';
import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import * as mastersService from '../masters/masters.service.js';
import * as tenancyService from '../tenancy/tenancy.service.js';

/**
 * Company settings (T-0901). One row per company, written section by section,
 * each PUT carrying `expectedVersion` (D2). Nothing here applies a setting:
 * M5/M6/M8 read documentDefaults / print, M40 reads the review policy.
 *
 * Audit goes through `recordOn`, inside the request transaction. There is no
 * cache, so there is nothing to invalidate; any cache added later must clear
 * through `afterCommit(client, ...)`.
 */

// ---------------------------------------------------------------- loading

async function loadSettings(client: PoolClient, companyId: string, forUpdate = false): Promise<SettingsRow> {
  const row = await repo.findSettings(client, companyId, forUpdate);
  if (!row) throw new Error('company_settings row missing: company was not provisioned.');
  return row;
}

/** Locks the row and checks the caller's version: a stale write is a 409 and writes nothing. */
async function lockAndCheck(ctx: SettingsCtx, expectedVersion: number): Promise<SettingsRow> {
  const row = await loadSettings(ctx.client, ctx.companyId, true);
  if (row.version !== expectedVersion) throw new AppError('SETTINGS_VERSION_CONFLICT', { current: row.version });
  return row;
}

function badField(field: string, code: ValidationCode): AppError {
  return new AppError('REQUEST_VALIDATION_FAILED', undefined, { fieldIssues: { [field]: [{ code }] } });
}

// ------------------------------------------------------------ view building

const idName = (id: string | null, name: string | null): { id: string; name: string } | null => (id && name !== null ? { id, name } : null);

async function ledgerRef(client: PoolClient, companyId: string, ledgerId: string | null): Promise<{ id: string; name: string } | null> {
  if (!ledgerId) return null;
  const [ledger] = await mastersService.getPostingLedgers(client, companyId, [ledgerId]);
  return ledger ? { id: ledger.id, name: ledger.name } : null;
}

async function bankAccountRef(client: PoolClient, companyId: string, id: string | null): Promise<{ id: string; name: string } | null> {
  if (!id) return null;
  const account = await mastersService.getBankAccount(client, companyId, id);
  return { id: account.id, name: account.name };
}

async function documentDefaultsOf(client: PoolClient, companyId: string, s: SettingsRow): Promise<DocumentDefaultsView> {
  return {
    taxInclusivePricing: s.taxInclusivePricing,
    roundOff: { enabled: s.roundOffEnabled, ledger: await ledgerRef(client, companyId, s.roundOffLedgerId) },
    defaultPaymentTermsDays: s.defaultPaymentTermsDays,
  };
}

/** Parts added to the designer later are switched on for a design saved before them; an unreadable one falls back to the shipped look. */
function designOf(s: SettingsRow): PrintDesign {
  const parsed = printDesign.safeParse(s.printDesign ?? {});
  return parsed.success ? parsed.data : DEFAULT_PRINT_DESIGN;
}

async function printOf(client: PoolClient, companyId: string, s: SettingsRow): Promise<PrintView> {
  return {
    paperSize: s.printPaperSize,
    showLogo: s.printShowLogo,
    showBankDetails: s.printShowBankDetails,
    bankAccount: await bankAccountRef(client, companyId, s.printBankAccountId),
    showSignature: s.printShowSignature,
    signatoryLabel: s.printSignatoryLabel,
    terms: s.printTerms,
    footer: s.printFooter,
    watermarkPendingReview: s.printWatermarkPendingReview,
    upiId: s.upiId,
    design: designOf(s),
  };
}

function featuresOf(toggles: ToggleRow[], onlyAvailable = true): FeatureView[] {
  const byKey = new Map(toggles.map((t) => [t.featureKey, t.enabled]));
  return COMPANY_FEATURES.filter((f) => !onlyAvailable || f.available).map((f) => {
    const stored = byKey.get(f.key);
    return { key: f.key, enabled: stored ?? f.default, isDefault: stored === undefined };
  });
}

// ------------------------------------------------------------- the resolver

interface ResolveInput {
  settings: Pick<SettingsRow, 'reviewPolicy'>;
  overrides: OverrideRow[];
  managingFirm: { id: string; name: string } | null;
}

/** D3, first match wins. Pure: the one place the order lives, shared by the list view and `resolveReviewPolicy`. */
function resolveWith(input: ResolveInput, type: ReviewDocumentTypeDef): ReviewResolution {
  const { managingFirm } = input;
  const override = input.overrides.find((o) => o.documentType === type.key);
  if (override) return { policy: override.policy, source: 'override', autoReason: null, managingFirm };
  if (input.settings.reviewPolicy !== 'auto') {
    return { policy: input.settings.reviewPolicy, source: 'company', autoReason: null, managingFirm };
  }
  if (!type.posts) return { policy: 'none', source: 'auto', autoReason: 'non_posting', managingFirm };
  if (managingFirm) return { policy: 'practice', source: 'auto', autoReason: 'engaged', managingFirm };
  return { policy: 'none', source: 'auto', autoReason: 'self_managed', managingFirm };
}

async function managingFirmOf(client: PoolClient, companyId: string): Promise<{ id: string; name: string } | null> {
  const engagement = await tenancyService.getManagingEngagement(client, companyId);
  return engagement ? { id: engagement.caFirmId, name: engagement.caFirmName } : null;
}

/**
 * The review policy that applies to `documentType` right now (D3). Read-only and
 * transaction-safe: it runs in the caller's transaction and writes nothing, so
 * it is evaluated again at every call (ending an engagement flips `auto`).
 */
export async function resolveReviewPolicy(
  client: PoolClient,
  companyId: string,
  documentType: string,
): Promise<ReviewResolution> {
  const type = findReviewDocumentType(documentType);
  if (!type) throw new AppError('SETTINGS_DOCUMENT_TYPE_UNKNOWN', { documentType });
  // Sequential on purpose: one PoolClient runs one query at a time (pg deprecates overlapping calls).
  const settings = await loadSettings(client, companyId);
  const overrides = await repo.listOverrides(client, companyId);
  const managingFirm = await managingFirmOf(client, companyId);
  return resolveWith({ settings, overrides, managingFirm }, type);
}

/**
 * The company-level default policy, ignoring per-type overrides (T-1804 D2). An `auto` setting is resolved
 * through the managing firm as for a posting document type.
 */
export async function resolveCompanyDefaultReviewPolicy(client: PoolClient, companyId: string): Promise<ReviewResolution> {
  const type = findReviewDocumentType('sales_invoice');
  if (!type) throw new AppError('SETTINGS_DOCUMENT_TYPE_UNKNOWN', { documentType: 'sales_invoice' });
  const settings = await loadSettings(client, companyId);
  const managingFirm = await managingFirmOf(client, companyId);
  return resolveWith({ settings, overrides: [], managingFirm }, type);
}

// -------------------------------------------------- reads for other modules

export async function getDocumentDefaults(client: PoolClient, companyId: string): Promise<DocumentDefaultsView> {
  return documentDefaultsOf(client, companyId, await loadSettings(client, companyId));
}

/** The company's own rules for one kind of entry (T-6502). */
export async function getEntryRules(client: PoolClient, companyId: string, type: EntryRuleType): Promise<EntryRules> {
  return resolveEntryRules((await loadSettings(client, companyId)).entryRules)[type];
}

export async function getPrintSettings(client: PoolClient, companyId: string): Promise<PrintView> {
  return printOf(client, companyId, await loadSettings(client, companyId));
}

/** Available features with their effective value. */
export async function getFeatures(client: PoolClient, companyId: string): Promise<FeatureView[]> {
  return featuresOf(await repo.listToggles(client, companyId));
}

/** Registry default when the company has no row; an unknown key is a programming error. */
export async function isFeatureEnabled(client: PoolClient, companyId: string, key: string): Promise<boolean> {
  const def = findCompanyFeature(key);
  if (!def) throw new AppError('SETTINGS_FEATURE_UNKNOWN', { feature: key });
  const toggle = (await repo.listToggles(client, companyId)).find((t) => t.featureKey === key);
  return toggle?.enabled ?? def.default;
}

export async function getDefaultLocale(client: PoolClient, companyId: string): Promise<string> {
  return (await loadSettings(client, companyId)).defaultLocale;
}

// -------------------------------------------------------------- the screens

async function viewOf(client: PoolClient, companyId: string, s?: SettingsRow): Promise<SettingsView> {
  const settings = s ?? (await loadSettings(client, companyId));
  const overrides = await repo.listOverrides(client, companyId);
  const toggles = await repo.listToggles(client, companyId);
  const managingFirm = await managingFirmOf(client, companyId);
  const documentDefaults = await documentDefaultsOf(client, companyId, settings);
  const print = await printOf(client, companyId, settings);
  const effective = REVIEW_DOCUMENT_TYPES.filter((t) => t.available && t.reviewable).map((t) => {
    const r = resolveWith({ settings, overrides, managingFirm }, t);
    return { documentType: t.key, policy: r.policy, source: r.source, autoReason: r.autoReason };
  });
  return {
    version: settings.version,
    general: { defaultLocale: settings.defaultLocale as SettingsView['general']['defaultLocale'] },
    documentDefaults,
    entryRules: resolveEntryRules(settings.entryRules),
    print,
    review: {
      policy: settings.reviewPolicy,
      overrides: overrides.map((o) => ({ documentType: o.documentType, policy: o.policy })),
      effective,
      managingFirm,
    },
    features: featuresOf(toggles),
    updatedAt: settings.updatedAt.toISOString(),
    updatedBy: idName(settings.updatedBy, settings.updatedByName),
  };
}

export async function getSettings(ctx: SettingsCtx): Promise<SettingsView> {
  return viewOf(ctx.client, ctx.companyId);
}

export async function getDocumentDefaultsView(ctx: SettingsCtx): Promise<DocumentDefaultsResponse> {
  const s = await loadSettings(ctx.client, ctx.companyId);
  return {
    version: s.version,
    defaultLocale: s.defaultLocale as DocumentDefaultsResponse['defaultLocale'],
    documentDefaults: await documentDefaultsOf(ctx.client, ctx.companyId, s),
    entryRules: resolveEntryRules(s.entryRules),
    features: featuresOf(await repo.listToggles(ctx.client, ctx.companyId)),
    watermarkPendingReview: s.printWatermarkPendingReview,
  };
}

// ------------------------------------------------------------------- writes

async function audit(ctx: SettingsCtx, action: string, summary: Record<string, unknown>): Promise<void> {
  await recordOn(
    ctx.client,
    {
      action,
      scopeType: 'company',
      scopeId: ctx.companyId,
      companyId: ctx.companyId,
      entityType: 'company_settings',
      entityId: ctx.companyId,
      summary,
    },
    ctx.actor,
  );
}

export async function putGeneral(ctx: SettingsCtx, body: PutGeneralBody): Promise<SettingsView> {
  const before = await lockAndCheck(ctx, body.expectedVersion);
  await repo.updateGeneral(ctx.client, ctx.companyId, ctx.actor.userId, body.defaultLocale);
  await audit(ctx, AUDIT_ACTIONS.SETTINGS_GENERAL_CHANGED, {
    from: { defaultLocale: before.defaultLocale },
    to: { defaultLocale: body.defaultLocale },
    version: before.version + 1,
  });
  return viewOf(ctx.client, ctx.companyId);
}

/** D8: an active, postable ledger; not a party control ledger and not in Duties & Taxes. */
async function assertRoundOffLedger(ctx: SettingsCtx, ledgerId: string): Promise<void> {
  const [ledger] = await mastersService.getPostingLedgers(ctx.client, ctx.companyId, [ledgerId]);
  if (!ledger || ledger.status !== 'active' || ledger.groupStatus !== 'active' || ledger.isPartyControl || ledger.inDutiesTaxes) {
    throw new AppError('SETTINGS_ROUND_OFF_LEDGER_INVALID', undefined, { fieldIssues: { 'roundOff.ledgerId': [{ code: 'INVALID' }] } });
  }
}

export async function putDocumentDefaults(ctx: SettingsCtx, body: PutDocumentDefaultsBody): Promise<SettingsView> {
  const before = await lockAndCheck(ctx, body.expectedVersion);
  const { enabled, ledgerId } = body.roundOff;
  if (enabled && ledgerId === null) {
    throw new AppError('SETTINGS_ROUND_OFF_LEDGER_REQUIRED', undefined, { fieldIssues: { 'roundOff.ledgerId': [{ code: 'REQUIRED' }] } });
  }
  if (ledgerId !== null) await assertRoundOffLedger(ctx, ledgerId);
  await repo.updateDocumentDefaults(ctx.client, ctx.companyId, ctx.actor.userId, {
    taxInclusivePricing: body.taxInclusivePricing,
    roundOffEnabled: enabled,
    roundOffLedgerId: ledgerId,
    defaultPaymentTermsDays: body.defaultPaymentTermsDays,
  });
  await audit(ctx, AUDIT_ACTIONS.SETTINGS_DOCUMENT_DEFAULTS_CHANGED, {
    from: {
      taxInclusivePricing: before.taxInclusivePricing,
      roundOffEnabled: before.roundOffEnabled,
      roundOffLedgerId: before.roundOffLedgerId,
      defaultPaymentTermsDays: before.defaultPaymentTermsDays,
    },
    to: {
      taxInclusivePricing: body.taxInclusivePricing,
      roundOffEnabled: enabled,
      roundOffLedgerId: ledgerId,
      defaultPaymentTermsDays: body.defaultPaymentTermsDays,
    },
    version: before.version + 1,
  });
  return viewOf(ctx.client, ctx.companyId);
}

/** Only the kinds sent are changed. A rule that does not belong to a kind is refused, so nobody relies on one that does nothing. */
export async function putEntryRules(ctx: SettingsCtx, body: PutEntryRulesBody): Promise<SettingsView> {
  const before = await lockAndCheck(ctx, body.expectedVersion);
  const current = resolveEntryRules(before.entryRules);
  const next = { ...current };
  const changes: Array<{ documentType: string; rule: string }> = [];
  for (const [type, rules] of Object.entries(body.rules) as Array<[EntryRuleType, Partial<EntryRules>]>) {
    for (const rule of Object.keys(rules) as EntryRuleKey[]) {
      if (!(ENTRY_RULE_TYPES[type] as readonly EntryRuleKey[]).includes(rule)) throw badField(`rules.${type}.${rule}`, 'INVALID');
      if (rules[rule] !== undefined && rules[rule] !== current[type][rule]) changes.push({ documentType: type, rule });
    }
    next[type] = { ...current[type], ...rules };
  }
  await repo.updateEntryRules(ctx.client, ctx.companyId, ctx.actor.userId, next);
  // The narration text is the company's own words, so the log says which rule changed, not what was typed.
  await audit(ctx, AUDIT_ACTIONS.SETTINGS_ENTRY_RULES_CHANGED, { changes, version: before.version + 1 });
  return viewOf(ctx.client, ctx.companyId);
}

export async function putPrint(ctx: SettingsCtx, body: PutPrintBody): Promise<SettingsView> {
  const before = await lockAndCheck(ctx, body.expectedVersion);
  if (body.bankAccountId !== null) {
    const [target] = await mastersService.getBankAccountPostingTargets(ctx.client, ctx.companyId, [body.bankAccountId]);
    if (!target || target.status !== 'active') {
      throw new AppError('SETTINGS_BANK_ACCOUNT_INVALID', undefined, { fieldIssues: { bankAccountId: [{ code: 'INVALID' }] } });
    }
  }
  const upiId = body.upiId === undefined ? before.upiId : body.upiId;
  const design = body.design ?? designOf(before);
  await repo.updatePrint(ctx.client, ctx.companyId, ctx.actor.userId, {
    paperSize: body.paperSize,
    showLogo: body.showLogo,
    showBankDetails: body.showBankDetails,
    bankAccountId: body.bankAccountId,
    showSignature: body.showSignature,
    signatoryLabel: body.signatoryLabel,
    terms: body.terms,
    footer: body.footer,
    watermarkPendingReview: body.watermarkPendingReview,
    upiId,
    design,
  });
  // No free text in the audit log: terms, footer, the signatory label and the UPI ID (often a phone number) appear only as "changed".
  await audit(ctx, AUDIT_ACTIONS.SETTINGS_PRINT_CHANGED, {
    from: {
      paperSize: before.printPaperSize,
      showLogo: before.printShowLogo,
      showBankDetails: before.printShowBankDetails,
      bankAccountId: before.printBankAccountId,
      showSignature: before.printShowSignature,
      design: designOf(before),
      watermarkPendingReview: before.printWatermarkPendingReview,
    },
    to: {
      paperSize: body.paperSize,
      showLogo: body.showLogo,
      showBankDetails: body.showBankDetails,
      bankAccountId: body.bankAccountId,
      showSignature: body.showSignature,
      design,
      watermarkPendingReview: body.watermarkPendingReview,
    },
    signatoryLabelChanged: before.printSignatoryLabel !== body.signatoryLabel,
    termsChanged: before.printTerms !== body.terms,
    footerChanged: before.printFooter !== body.footer,
    upiIdChanged: before.upiId !== upiId,
    version: before.version + 1,
  });
  return viewOf(ctx.client, ctx.companyId);
}

export async function putReviewPolicy(ctx: SettingsCtx, body: PutReviewPolicyBody): Promise<SettingsView> {
  const before = await lockAndCheck(ctx, body.expectedVersion);
  const seen = new Set<string>();
  for (const [index, o] of body.overrides.entries()) {
    const type = findReviewDocumentType(o.documentType);
    if (!type) throw new AppError('SETTINGS_DOCUMENT_TYPE_UNKNOWN', { documentType: o.documentType });
    // `statement_batch` is a gate type (Q-REV-14 A): not in the reviewable list, but it may be overridden.
    if (!type.reviewable && type.key !== 'statement_batch') {
      throw new AppError('SETTINGS_DOCUMENT_TYPE_NOT_REVIEWABLE', { documentType: o.documentType });
    }
    if (seen.has(o.documentType)) throw badField(`overrides.${index}.documentType`, 'ALREADY_EXISTS');
    seen.add(o.documentType);
  }

  const oldOverrides = await repo.listOverrides(ctx.client, ctx.companyId);
  const oldBy = new Map(oldOverrides.map((o) => [o.documentType, o.policy]));
  const newBy = new Map(body.overrides.map((o) => [o.documentType, o.policy]));
  const added = body.overrides.filter((o) => !oldBy.has(o.documentType)).map((o) => ({ documentType: o.documentType, to: o.policy }));
  const changed = body.overrides
    .filter((o) => oldBy.has(o.documentType) && oldBy.get(o.documentType) !== o.policy)
    .map((o) => ({ documentType: o.documentType, from: oldBy.get(o.documentType), to: o.policy }));
  const removed = oldOverrides.filter((o) => !newBy.has(o.documentType)).map((o) => ({ documentType: o.documentType, from: o.policy }));

  await repo.updateReviewPolicy(ctx.client, ctx.companyId, ctx.actor.userId, body.policy);
  await repo.replaceOverrides(ctx.client, ctx.companyId, ctx.actor.userId, body.overrides);
  await audit(ctx, AUDIT_ACTIONS.SETTINGS_REVIEW_POLICY_CHANGED, {
    from: before.reviewPolicy,
    to: body.policy,
    overridesAdded: added,
    overridesChanged: changed,
    overridesRemoved: removed,
    version: before.version + 1,
  });
  return viewOf(ctx.client, ctx.companyId);
}

export async function putFeatures(ctx: SettingsCtx, body: PutFeaturesBody): Promise<SettingsView> {
  const before = await lockAndCheck(ctx, body.expectedVersion);
  const seen = new Set<string>();
  for (const [index, f] of body.features.entries()) {
    const def = findCompanyFeature(f.key);
    if (!def) throw new AppError('SETTINGS_FEATURE_UNKNOWN', { feature: f.key });
    if (!def.available) throw new AppError('SETTINGS_FEATURE_UNAVAILABLE', { feature: f.key });
    if (seen.has(f.key)) throw badField(`features.${index}.key`, 'ALREADY_EXISTS');
    seen.add(f.key);
  }
  const current = new Map(featuresOf(await repo.listToggles(ctx.client, ctx.companyId), false).map((f) => [f.key, f.enabled]));
  const changes = body.features.map((f) => ({ key: f.key, from: current.get(f.key) ?? false, to: f.enabled }));
  for (const f of body.features) await repo.upsertToggle(ctx.client, ctx.companyId, ctx.actor.userId, f.key, f.enabled);
  await repo.bumpVersion(ctx.client, ctx.companyId, ctx.actor.userId);
  await audit(ctx, AUDIT_ACTIONS.SETTINGS_FEATURES_CHANGED, { changes, version: before.version + 1 });
  return viewOf(ctx.client, ctx.companyId);
}
