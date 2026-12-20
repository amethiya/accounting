import type { FastifyPluginAsyncZod } from '../../common/http.js';
/**
 * The company settings API (T-0901), all under `/api/v1/settings`. Every
 * `requiredPermission` is written out literally at the call site (T-0207
 * enumeration). All resolve against the admitting assignment's set for the
 * `X-Company-Id` company. The company guard is a `preValidation` hook so a
 * company-less caller gets 403 before any body is parsed; RLS sits underneath.
 * `GET /settings/document-defaults` is `company.view` on purpose (D11): a
 * document-entry user fills forms without holding `settings.view`.
 */
export declare const settingsRoutes: FastifyPluginAsyncZod;
