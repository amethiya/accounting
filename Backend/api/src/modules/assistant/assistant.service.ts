import type { AskAssistantBody, AssistantAnswer } from '@books/shared';
import { WEB_FEATURES, buildAskIndex, rankForQuestion, type FeatureEntry, type FeatureLanguage } from '@books/shared/feature-registry';
import type { PoolClient } from 'pg';

import { localLlmProvider, type LlmProvider } from './assistant.provider.js';
import { permissionScopeOf, type TenancyContext } from '../../common/context.js';
import * as rbacService from '../rbac/rbac.service.js';
import * as settingsService from '../settings/settings.service.js';

/** M24 - answers a question from the guides of the feature registry. Reads nothing from the books and stores nothing. */
export interface AssistantCtx {
  client: PoolClient;
  userId: string;
  tenancy: TenancyContext;
}

const MAX_GUIDES = 4;
const index = buildAskIndex(WEB_FEATURES.filter((e) => e.status === 'available' && e.text.en.guide));

const linkOf = (entry: FeatureEntry, language: FeatureLanguage) => ({ featureId: entry.id, title: entry.text[language].title, route: entry.route?.includes(':') ? null : entry.route });

/** Same rules as the sidebar and the search box, decided on the server: mode, permissions, side and switched-on features. */
async function visibleTo(ctx: AssistantCtx): Promise<(entry: FeatureEntry) => boolean> {
  const { tenancy } = ctx;
  const mode = tenancy.companyId !== null ? 'company' : tenancy.scopeType === 'ca_firm' ? 'practice' : 'any';
  const scope = permissionScopeOf(tenancy);
  const held = new Set<string>(await rbacService.getEffectivePermissions(ctx.userId, scope.scopeType, scope.scopeId));
  const clientSide = scope.scopeType === 'company' || scope.scopeType === 'platform';
  const switchedOn = new Map<string, boolean>();
  if (tenancy.companyId !== null) {
    for (const gate of new Set(index.items.flatMap(({ entry }) => entry.featureGate ?? []))) {
      switchedOn.set(gate, await settingsService.isFeatureEnabled(ctx.client, tenancy.companyId, gate));
    }
  }
  return (entry) =>
    (entry.mode === 'any' || entry.mode === mode) &&
    entry.allOf.every((key) => held.has(key)) &&
    (entry.anyOf === undefined || entry.anyOf.some((key) => held.has(key))) &&
    (!entry.clientSideOnly || clientSide) &&
    (!entry.featureGate || switchedOn.get(entry.featureGate) === true);
}

export async function ask(ctx: AssistantCtx, { question, language }: AskAssistantBody, provider: LlmProvider = localLlmProvider): Promise<AssistantAnswer> {
  const entries = rankForQuestion(index, question, { isVisible: await visibleTo(ctx), limit: MAX_GUIDES }).map((hit) => hit.entry);
  if (entries.length === 0) return { answer: null, others: [] };
  const guides = entries.map((e) => ({ id: e.id, title: e.text[language].title, description: e.text[language].description, steps: e.text[language].guide?.steps ?? [] }));
  const picked = await provider.answer({ question, language, guides });
  // A model may only choose among the guides it was given.
  const entry = entries.find((e) => e.id === picked.guideId);
  const others = entries.filter((e) => e !== entry).map((e) => linkOf(e, language));
  if (!entry) return { answer: null, others };
  const guide = entry.text[language].guide;
  return { answer: { ...linkOf(entry, language), reply: picked.reply, steps: guide?.steps ?? [], tips: guide?.tips ?? [] }, others };
}
