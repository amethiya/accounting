import { USAGE_AREAS, type AiImproveNote } from '@books/shared';
import { z } from 'zod';

import { getUsage } from '../../platform-admin/platform-admin.service.js';
import { AiStop, question, type WideFeature } from '../ai.types.js';

/** For the platform's own people: what to improve next, from how often each part of the app is used. Counts only, never books or names. */
const POINTS_MAX = 6;

export const improveNote: WideFeature = {
  over: 'platform',
  prepare: async (ctx) => {
    const u = await getUsage({ client: ctx.client, permissions: new Set(), actor: { userId: ctx.userId, ip: '', requestId: '' } }, { days: '30', audience: 'all' });
    if (u.activePeople === 0) throw new AiStop('nothing');
    const areas = u.areas.map(
      (a) => `${a.area} | ${a.people} | ${a.previousPeople} | ${a.firms} | ${a.changes} | ${a.corrections} | ${a.failures} | ${a.slow} | ${a.planBlocks}`,
    );
    return question({
      tier: 'small',
      system: `You advise the owners of an Indian accounting app on what to improve next. Write for people who are not programmers, in simple English. Give the ${POINTS_MAX} most useful points at most, the most important first. Each says what to do and why, with the figures that show it. Do not guess at causes the counts cannot show; suggest finding out instead. A part nobody uses may be hard to find, not wanted, or simply new.`,
      parts: [
        {
          text: `Last ${u.days} days: ${u.activePeople} people (${u.previousActivePeople} in the ${u.days} days before), ${u.activeFirms} of ${u.totalFirms} accounting firms, ${u.changes} saves (${u.previousChanges} before).
part of the app | people | people before | firms | saves | corrections | errors | slow answers | stopped by the plan\n${areas.join('\n')}`,
        },
      ],
      schema: z.object({ points: z.array(z.object({ area: z.enum(['general', ...USAGE_AREAS]), what: z.string(), why: z.string() })) }),
      maxTokens: 5000,
      finish: async (_after, a): Promise<AiImproveNote> => {
        const points = a.points.filter((p) => p.what.trim() !== '').slice(0, POINTS_MAX);
        if (points.length === 0) throw new AiStop('unreadable');
        return { days: u.days, points: points.map((p) => ({ area: p.area === 'general' ? null : p.area, what: p.what.trim().slice(0, 300), why: p.why.trim().slice(0, 600) })) };
      },
    });
  },
};
