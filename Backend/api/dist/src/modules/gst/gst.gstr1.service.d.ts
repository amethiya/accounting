import { type Gstr1SectionQuery, type Gstr1SectionResponse, type Gstr1SummaryView, type Gstr1Section } from '@books/shared';
import type { Gstr1Working } from './gst.gstr1.compute.js';
import type { GstCtx } from './gst.types.js';
/** T-1902 D8/D9: the GSTR-1 summary and section pages, both cut from one `buildGstr1Working` pass. */
export declare function getSummary(ctx: GstCtx, period: string): Promise<Gstr1SummaryView>;
export declare function pageRows(working: Gstr1Working, section: Gstr1Section, query: Pick<Gstr1SectionQuery, 'page' | 'pageSize' | 'search'>): Gstr1SectionResponse;
export declare function getSection(ctx: GstCtx, section: string, query: Gstr1SectionQuery): Promise<Gstr1SectionResponse>;
