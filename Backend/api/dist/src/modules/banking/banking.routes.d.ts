import './banking.sources.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * Banking (M8), under `/api/v1/banking` (each sub-plugin declares its full `/banking/...` paths, like expenses). T-1601 registers five empty sub-plugins so the later tickets edit
 * disjoint files: settlements (T-1602), documents (T-1603), contra (T-1604), cheques (T-1606),
 * reconciliation (T-1607). Static paths (`/cheques`, `/reconciliation`, `/open-items`, `/settlements`,
 * `/contras`) must be registered before the `/:type` document routes by the ticket that adds them.
 */
export declare const bankingRoutes: FastifyPluginAsyncZod;
