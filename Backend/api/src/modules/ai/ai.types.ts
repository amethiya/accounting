import type { AiFeature, AiProblem, AiTier } from '@books/shared';
import type { z } from 'zod';

import type { AiPart } from './ai.providers.js';
import type { PermissionKey } from '../../db/seeds/permission-matrix.js';
import type { ReviewCtx } from '../review/review.types.js';

/** A company's data, as the person who asked may see it. The same shape every other module's services take. */
export type CompanyCtx = ReviewCtx;
/** The accounting firm's or the platform's question: no company's books are open. */
export interface WideCtx {
  client: ReviewCtx['client'];
  userId: string;
}

/** Everything one question needs. `finish` turns the answer into what the person sees, on our side, with the books open again. */
export interface Question<Out, Ctx> {
  tier: AiTier;
  system: string;
  parts: AiPart[];
  schema: z.ZodType<Out, z.ZodTypeDef, unknown>;
  maxTokens: number;
  finish: (ctx: Ctx, answer: Out) => Promise<unknown>;
}

export interface CompanyFeature {
  over: 'company';
  /** Checked when asked and again when it runs. */
  needs: PermissionKey;
  /** False only when nothing of the company is sent. */
  sendsData: boolean;
  /** What `needs` cannot say, such as a right that depends on the paper. Throws. */
  check?: (ctx: CompanyCtx, input: never) => Promise<void>;
  prepare: (ctx: CompanyCtx, input: never) => Promise<Question<never, CompanyCtx>>;
}
export interface WideFeature {
  over: 'firm' | 'platform';
  prepare: (ctx: WideCtx, input: never) => Promise<Question<never, WideCtx>>;
}
export type FeatureDefinition = CompanyFeature | WideFeature;
export type AskedFeature = Exclude<AiFeature, 'statement_read'>;

/** Ends a run for a reason the person is told, without asking the AI company. */
export class AiStop extends Error {
  constructor(readonly problem: AiProblem) {
    super(problem);
  }
}

/** Keeps the parts of one question together while its types are known; the runner only passes the answer through. */
export const question = <Out, Ctx>(q: Question<Out, Ctx>): Question<never, Ctx> => q as unknown as Question<never, Ctx>;
