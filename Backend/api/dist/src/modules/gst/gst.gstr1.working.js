import { computeGstr1 } from './gst.gstr1.compute.js';
import { loadGstSource } from './gst.source.js';
/**
 * T-1902 D9 - the one place a GSTR-1 working is built. Summary, section pages, exports (T-1903) and snapshots (T-1908)
 * all call this; nothing is cached, so every reader sees the same books.
 */
export async function buildGstr1Working(ctx, period) {
    const source = await loadGstSource(ctx, period);
    return { source, working: computeGstr1(source.input) };
}
//# sourceMappingURL=gst.gstr1.working.js.map