import type {
  OnboardPartnerBody,
  OnboardPartnerResult,
  PartnerDetail,
  PartnerSlugCheck,
  PartnerSummary,
  PartnerSummaryList,
  PartnerSummaryQuery,
} from '@books/shared';
import type { PoolClient } from 'pg';

import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import type { TenancyContext } from '../../common/context.js';
import { AppError } from '../../common/errors.js';
import { recordOn } from '../audit/audit.service.js';
import { appUrlOf } from '../branding/branding.app-url.js';
import { connectedHosts } from '../branding/branding.domains.service.js';
import * as brandsService from '../branding/branding.manage.service.js';
import * as rbacService from '../rbac/rbac.service.js';
import { createSubscription } from '../subscriptions/billing.service.js';
import { PLATFORM } from '../subscriptions/billing.types.js';
import * as tenancyService from '../tenancy/tenancy.service.js';
import * as invitationsService from '../users/users.invitations.service.js';
import type { MemberScope } from '../users/users.members.service.js';

/**
 * M44: partner firms. This module owns no table: it composes tenancy (partner, CA firm), branding (the partner's brand)
 * and users (the owner's invitation) through their public services, on the request's one transaction, so onboarding
 * creates everything or nothing.
 */
export interface PartnersCtx {
  client: PoolClient;
  tenancy: TenancyContext;
  actor: { userId: string; ip: string; requestId: string };
}

const OWNER_PARTNER_ROLE = 'partner-admin';
const OWNER_FIRM_ROLE = 'ca-owner';
/** Stands for "a partner / firm that does not exist yet": nobody holds a role there, so only platform authority counts. */
const NOT_YET = '00000000-0000-0000-0000-000000000000';

const portalUrl = (slug: string, customHost: string | null = null): string => appUrlOf({ partnerSlug: slug, customHost });

function brandsCtx(ctx: PartnersCtx): brandsService.BrandsCtx {
  const scopeType = ctx.tenancy.scopeType === 'platform' ? 'platform' : 'partner';
  return { client: ctx.client, actor: ctx.actor, scopeType, partnerId: scopeType === 'partner' ? ctx.tenancy.partnerId : null };
}

interface OwnerRoles {
  partnerRoleId: string;
  firmRoleId: string;
}

/**
 * The two roles an owner gets, or null when this caller may not grant both. The rule is rbac's own (no one hands out a
 * permission they do not hold), so today only a Super Admin can onboard; Platform Admin lacks the books permissions.
 */
async function grantableOwnerRoles(ctx: PartnersCtx): Promise<OwnerRoles | null> {
  if (ctx.tenancy.scopeType !== 'platform') return null;
  const find = async (scopeType: 'partner' | 'ca_firm', slug: string): Promise<string | null> => {
    const roles = await rbacService.listAssignableRolesAt(ctx.client, ctx.actor.userId, { scopeType, scopeId: NOT_YET }, null);
    const match = roles.find(({ role }) => role.slug === slug && role.isSystem);
    return match?.assignable ? match.role.id : null;
  };
  const partnerRoleId = await find('partner', OWNER_PARTNER_ROLE);
  const firmRoleId = await find('ca_firm', OWNER_FIRM_ROLE);
  return partnerRoleId && firmRoleId ? { partnerRoleId, firmRoleId } : null;
}

type PartnerRow = Awaited<ReturnType<typeof tenancyService.getPartnerInScope>>;

async function toSummaries(ctx: PartnersCtx, partners: PartnerRow[]): Promise<PartnerSummary[]> {
  const trees = await tenancyService.getPartnerTrees(ctx.client, partners.map((p) => p.id));
  const brands = (await brandsService.list(brandsCtx(ctx), { status: 'active' })).items;
  const hosts = await connectedHosts(ctx.client, partners.map((p) => p.id));
  const brandOf = new Map(brands.flatMap((brand) => (brand.partner ? [[brand.partner.id, brand] as const] : [])));
  return partners.map((partner) => {
    const tree = trees.get(partner.id);
    const brand = brandOf.get(partner.id);
    return {
      id: partner.id,
      name: partner.name,
      slug: partner.slug,
      portalUrl: portalUrl(partner.slug, hosts.get(partner.id)),
      status: partner.status,
      firmCount: tree?.firmCount ?? 0,
      activeClientCount: tree?.activeClientCount ?? 0,
      brand: brand ? { id: brand.id, name: brand.name, logoUrl: brand.logoUrl, primaryLight: brand.primaryLight } : null,
      createdAt: partner.createdAt,
    };
  });
}

const worksWithPartners = (ctx: PartnersCtx): boolean => ctx.tenancy.scopeType === 'platform' || ctx.tenancy.scopeType === 'partner';

/** Platform staff see every partner; a partner sees itself; a CA firm or company sees none. */
export async function listPartners(ctx: PartnersCtx, query: PartnerSummaryQuery): Promise<PartnerSummaryList> {
  if (!worksWithPartners(ctx)) return { data: [], page: query.page, pageSize: query.pageSize, total: 0, totalPages: 0, canOnboard: false };
  const page = await tenancyService.listPartners(ctx.client, ctx.actor.userId, query);
  // The counts run under the acting session, so rows must match the acting scope, not everything the caller could reach.
  const rows = ctx.tenancy.scopeType === 'platform' ? page.data : page.data.filter((p) => p.id === ctx.tenancy.scopeId);
  return {
    ...page,
    ...(rows.length === page.data.length ? {} : { total: rows.length, totalPages: 1 }),
    data: await toSummaries(ctx, rows),
    canOnboard: (await grantableOwnerRoles(ctx)) !== null,
  };
}

export async function getPartner(ctx: PartnersCtx, partnerId: string): Promise<PartnerDetail> {
  if (!worksWithPartners(ctx)) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
  const partner = await tenancyService.getPartnerInScope(ctx.client, ctx.tenancy, partnerId);
  const [summary] = await toSummaries(ctx, [partner]);
  if (!summary) throw new AppError('TENANCY_PARTNER_NOT_FOUND');
  const tree = (await tenancyService.getPartnerTrees(ctx.client, [partnerId])).get(partnerId);
  const firms = await tenancyService.listPartnerFirms(ctx.client, partnerId);
  const people = await rbacService.listAssignmentsAt(ctx.client, { scopeType: 'partner', scopeId: partnerId });
  // A copied brand starts at version 1; every save or upload raises it.
  const customised = summary.brand ? (await brandsService.get(brandsCtx(ctx), summary.brand.id)).version > 1 : false;
  return {
    ...summary,
    closedClientCount: tree?.closedClientCount ?? 0,
    firms: firms.map((f) => ({ id: f.id, name: f.name, registrationNumber: f.registrationNumber, status: f.status, activeClientCount: f.activeClientCount })),
    setup: {
      ownerJoined: people.some((person) => person.permissionKeys.includes('users.edit')),
      brandCustomised: customised,
      hasClients: summary.activeClientCount > 0,
    },
    canChangeStatus: ctx.tenancy.scopeType === 'platform',
  };
}

export async function checkSlug(ctx: PartnersCtx, slug: string): Promise<PartnerSlugCheck> {
  if (ctx.tenancy.scopeType !== 'platform') throw new AppError('TENANCY_PARTNER_CREATE_FORBIDDEN');
  return { slug, available: await tenancyService.isPartnerSlugFree(ctx.client, slug), portalUrl: portalUrl(slug) };
}

/** Partner, its CA firm, its brand and the owner's invitation, together. The e-mail leaves only after COMMIT. */
export async function onboardPartner(ctx: PartnersCtx, body: OnboardPartnerBody): Promise<OnboardPartnerResult> {
  const { client, actor, tenancy } = ctx;
  const ownerRoles = await grantableOwnerRoles(ctx);
  if (!ownerRoles) throw new AppError('TENANCY_PARTNER_CREATE_FORBIDDEN');

  const partner = await tenancyService.createPartner(client, actor.userId, { name: body.name, slug: body.slug }, actor);
  const firm = await tenancyService.createCaFirm(
    client,
    actor.userId,
    tenancy,
    { name: body.name, partnerId: partner.id, ...(body.registrationNumber ? { registrationNumber: body.registrationNumber } : {}) },
    actor,
  );
  const brand = await brandsService.create(brandsCtx(ctx), { name: body.brandName, partnerId: partner.id });

  const partnerScope: MemberScope = { kind: 'partner', id: partner.id, ref: { scopeType: 'partner', scopeId: partner.id }, partnerId: partner.id };
  const firmScope: MemberScope = { kind: 'ca_firm', id: firm.id, ref: { scopeType: 'ca_firm', scopeId: firm.id }, partnerId: partner.id };
  const invitation = await invitationsService.createInvitation(
    client,
    partnerScope,
    actor.userId,
    { ...body.owner, roleIds: [ownerRoles.partnerRoleId] },
    actor,
    { firm: firmScope, roleIds: [ownerRoles.firmRoleId] },
  );

  if (body.plan) await createSubscription({ client, issuer: PLATFORM, actor }, { subjectType: 'partner', subjectId: partner.id, ...body.plan });

  await recordOn(
    client,
    {
      action: AUDIT_ACTIONS.PARTNER_ONBOARDED,
      scopeType: 'platform',
      scopeId: null,
      entityType: 'partner',
      entityId: partner.id,
      summary: { name: partner.name, slug: partner.slug, caFirmId: firm.id, brandId: brand.id, invitationId: invitation.id, planId: body.plan?.planId ?? null },
    },
    actor,
  );
  return { partnerId: partner.id, caFirmId: firm.id, brandId: brand.id, invitationId: invitation.id, portalUrl: portalUrl(partner.slug), ownerEmail: invitation.email };
}
