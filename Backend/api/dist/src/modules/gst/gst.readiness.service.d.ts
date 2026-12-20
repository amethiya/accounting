import { type GstReadinessView, type ReadinessCheck } from '@books/shared';
import { type Gstr1Working } from './gst.gstr1.compute.js';
import type { GstSource } from './gst.source.js';
import type { GstCtx } from './gst.types.js';
export declare function computeChecks(source: GstSource, working: Gstr1Working): ReadinessCheck[];
/** `GET /gst/readiness`. Works for an unregistered company: only the registration check is returned. */
export declare function getReadiness(ctx: GstCtx, period: string): Promise<GstReadinessView>;
