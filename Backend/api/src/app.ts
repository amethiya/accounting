import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';

import { API_PREFIX } from './config/constants.js';
import { env } from './config/env.js';
import { accountingAuditLockRoutes } from './modules/accounting/accounting.audit-lock.routes.js';
import { accountingMemosRoutes } from './modules/accounting/accounting.memos.routes.js';
import { accountingRoutes } from './modules/accounting/accounting.routes.js';
import { aiAdminRoutes, aiRoutes } from './modules/ai/ai.routes.js';
import { assistantRoutes } from './modules/assistant/assistant.routes.js';
import { auditRoutes } from './modules/audit/audit.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { backupRoutes } from './modules/backups/backups.routes.js';
import { bankingRoutes } from './modules/banking/banking.routes.js';
import { brandingPublicRoutes } from './modules/branding/branding.public.routes.js';
import { brandingRoutes } from './modules/branding/branding.routes.js';
import { budgetsRoutes } from './modules/budgets/budgets.routes.js';
import { caWorkspaceRoutes } from './modules/ca-workspace/ca-workspace.routes.js';
import { cashPlanRoutes } from './modules/cash-plan/cash-plan.routes.js';
import { clientPortalRoutes } from './modules/client-portal/client-portal.routes.js';
import { clientRequestsRoutes } from './modules/client-requests/client-requests.routes.js';
import { consolidationRoutes } from './modules/consolidation/consolidation.routes.js';
import { crmRoutes } from './modules/crm/crm.routes.js';
import { customRolesRoutes } from './modules/custom-roles/custom-roles.routes.js';
import { customerPortalRoutes } from './modules/customer-portal/customer-portal.routes.js';
import { dashboardRoutes } from './modules/dashboard/dashboard.routes.js';
import { documentsRoutes } from './modules/documents/documents.routes.js';
import { einvoicesRoutes } from './modules/einvoices/einvoices.routes.js';
import { ewayBillsRoutes } from './modules/eway-bills/eway-bills.routes.js';
import { expensesRoutes } from './modules/expenses/expenses.routes.js';
import { exportsRoutes } from './modules/exports/exports.routes.js';
import { firmFeesRoutes } from './modules/firm-fees/firm-fees.routes.js';
import { fixedAssetsRoutes } from './modules/fixed-assets/fixed-assets.routes.js';
import { gstPlatformRoutes } from './modules/gst/gst.platform.routes.js';
import { gstRoutes } from './modules/gst/gst.routes.js';
import { gstAdvancesRoutes } from './modules/gst-advances/gst-advances.routes.js';
import { gstConnectAdminRoutes, gstConnectRoutes } from './modules/gst-connect/gst-connect.routes.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { importsRoutes } from './modules/imports/imports.routes.js';
import { inventoryRoutes } from './modules/inventory/inventory.routes.js';
import { jobWorkRoutes } from './modules/job-work/job-work.routes.js';
import { lateInterestRoutes } from './modules/late-interest/late-interest.routes.js';
import { loansRoutes } from './modules/loans/loans.routes.js';
import { manufacturingRoutes } from './modules/manufacturing/manufacturing.routes.js';
import { marketYardRoutes } from './modules/market-yard/market-yard.routes.js';
import { mastersRoutes } from './modules/masters/masters.routes.js';
import { multicurrencyRoutes } from './modules/multicurrency/multicurrency.routes.js';
import { noticesRoutes } from './modules/notices/notices.routes.js';
import { notificationsRoutes } from './modules/notifications/notifications.routes.js';
import { numberingRoutes } from './modules/numbering/numbering.routes.js';
import { onlineSalesRoutes } from './modules/online-sales/online-sales.routes.js';
import { partnersRoutes } from './modules/partners/partners.routes.js';
import { payrollRoutes } from './modules/payroll/payroll.routes.js';
import { platformAdminRoutes } from './modules/platform-admin/platform-admin.routes.js';
import { platformAnalyticsRoutes } from './modules/platform-analytics/platform-analytics.routes.js';
import { posRoutes } from './modules/pos/pos.routes.js';
import { printingRoutes } from './modules/printing/printing.routes.js';
import { procurementRoutes } from './modules/procurement/procurement.routes.js';
import { projectsRoutes } from './modules/projects/projects.routes.js';
import { purchaseRoutes } from './modules/purchase/purchase.routes.js';
import { rbacRoutes } from './modules/rbac/rbac.routes.js';
import { reportsExportRoutes } from './modules/reports/reports.export.routes.js';
import { reportsRoutes } from './modules/reports/reports.routes.js';
import { retentionRoutes } from './modules/retention/retention.routes.js';
import { approvalRulesRoutes } from './modules/review/review.approvals.routes.js';
import { reviewQueueRoutes } from './modules/review/review.queue.routes.js';
import { reviewRoutes } from './modules/review/review.routes.js';
import { salesRoutes } from './modules/sales/sales.routes.js';
import { settingsRoutes } from './modules/settings/settings.routes.js';
import { settingsSignatureRoutes } from './modules/settings/settings.signature.routes.js';
import { sharesRoutes } from './modules/shares/shares.routes.js';
import { signOffRoutes } from './modules/sign-offs/sign-offs.routes.js';
import { smallSuppliersRoutes } from './modules/small-suppliers/small-suppliers.routes.js';
import { statementRoutes } from './modules/statement/statement.routes.js';
import { billingPublicRoutes } from './modules/subscriptions/billing.public.routes.js';
import { subscriptionsRoutes } from './modules/subscriptions/subscriptions.routes.js';
import { supportAccessRoutes } from './modules/support-access/support-access.routes.js';
import { tasksRoutes } from './modules/tasks/tasks.routes.js';
import { tdsRoutes } from './modules/tds/tds.routes.js';
import { tenancyEngagementRoutes } from './modules/tenancy/tenancy.engagements.routes.js';
import { tenancyRoutes } from './modules/tenancy/tenancy.routes.js';
import { tradingAccountsRoutes } from './modules/trading-accounts/trading-accounts.routes.js';
import { usersRoutes } from './modules/users/users.routes.js';
import { websiteLeadsRoutes } from './modules/website-leads/website-leads.routes.js';
import { whatsappPublicRoutes, whatsappRoutes } from './modules/whatsapp/whatsapp.routes.js';
import { auditPlugin } from './plugins/audit.plugin.js';
import { authPlugin } from './plugins/auth.plugin.js';
import { entitlementPlugin } from './plugins/entitlement.plugin.js';
import { errorHandlerPlugin } from './plugins/error-handler.plugin.js';
import { rbacPlugin } from './plugins/rbac.plugin.js';
import { securityPlugin } from './plugins/security.plugin.js';
import { swaggerPlugin } from './plugins/swagger.plugin.js';
import { tenancyPlugin } from './plugins/tenancy.plugin.js';
import { usagePlugin } from './plugins/usage.plugin.js';

/**
 * Builds (but does not start listening on) a fully-configured Fastify
 * instance. Kept separate from main.ts so tests can build an app and use
 * `.inject()` / Supertest without binding a real port.
 *
 * Phase 2 plugin order (PROGRESS.md "Next" item 1, HANDOFF §3.2's folder
 * layout comment): error handler → security → audit → auth → tenancy → rbac
 * → routes.
 *   - error handler first: must be registered before anything that can throw.
 *   - audit before auth/rbac: both depend on the `AuditWriter` being wired
 *     (plugins/audit.plugin.ts) before any route that records an entry runs;
 *     it has no request hook of its own, so "before routes" is what matters.
 *   - auth before tenancy before rbac: each reads what the previous one
 *     attached to the request — see common/context.ts's header comment for
 *     the exact chain (request.auth → request.tenancy → the permission
 *     check) and each plugin's own doc comment for why.
 */
export function buildApp(): FastifyInstance {
  const app = Fastify({
    trustProxy: env.TRUST_PROXY ?? false,
    logger: {
      level: env.NODE_ENV === 'test' ? 'silent' : env.API_LOG_LEVEL,
    },
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  void app.register(errorHandlerPlugin);
  void app.register(securityPlugin);
  // The list of every address and field is for developers, not for a live server's visitors.
  if (env.NODE_ENV !== 'production') void app.register(swaggerPlugin);
  void app.register(auditPlugin);
  void app.register(authPlugin);
  void app.register(tenancyPlugin);
  void app.register(rbacPlugin);
  void app.register(entitlementPlugin);
  void app.register(usagePlugin);

  void app.register(healthRoutes, { prefix: API_PREFIX });
  void app.register(authRoutes, { prefix: API_PREFIX });
  void app.register(rbacRoutes, { prefix: API_PREFIX });
  void app.register(tenancyRoutes, { prefix: API_PREFIX });
  void app.register(tenancyEngagementRoutes, { prefix: API_PREFIX });
  void app.register(usersRoutes, { prefix: API_PREFIX });
  void app.register(auditRoutes, { prefix: API_PREFIX });
  void app.register(mastersRoutes, { prefix: API_PREFIX });
  void app.register(statementRoutes, { prefix: API_PREFIX });
  void app.register(accountingRoutes, { prefix: API_PREFIX });
  void app.register(accountingAuditLockRoutes, { prefix: API_PREFIX });
  void app.register(accountingMemosRoutes, { prefix: API_PREFIX });
  void app.register(settingsRoutes, { prefix: API_PREFIX });
  void app.register(settingsSignatureRoutes, { prefix: API_PREFIX });
  void app.register(printingRoutes, { prefix: API_PREFIX });
  void app.register(numberingRoutes, { prefix: API_PREFIX });
  void app.register(reviewRoutes, { prefix: API_PREFIX });
  void app.register(approvalRulesRoutes, { prefix: API_PREFIX });
  void app.register(assistantRoutes, { prefix: API_PREFIX });
  void app.register(aiRoutes, { prefix: API_PREFIX });
  void app.register(aiAdminRoutes, { prefix: API_PREFIX });
  void app.register(budgetsRoutes, { prefix: API_PREFIX });
  void app.register(consolidationRoutes, { prefix: API_PREFIX });
  void app.register(customRolesRoutes, { prefix: API_PREFIX });
  void app.register(reviewQueueRoutes, { prefix: API_PREFIX });
  void app.register(inventoryRoutes, { prefix: API_PREFIX });
  void app.register(salesRoutes, { prefix: API_PREFIX });
  void app.register(purchaseRoutes, { prefix: API_PREFIX });
  void app.register(expensesRoutes, { prefix: API_PREFIX });
  void app.register(bankingRoutes, { prefix: API_PREFIX });
  void app.register(reportsRoutes, { prefix: API_PREFIX });
  void app.register(reportsExportRoutes, { prefix: API_PREFIX });
  void app.register(dashboardRoutes, { prefix: API_PREFIX });
  void app.register(retentionRoutes, { prefix: API_PREFIX });
  void app.register(backupRoutes, { prefix: API_PREFIX });
  void app.register(clientRequestsRoutes, { prefix: API_PREFIX });
  void app.register(notificationsRoutes, { prefix: API_PREFIX });
  void app.register(caWorkspaceRoutes, { prefix: API_PREFIX });
  void app.register(firmFeesRoutes, { prefix: API_PREFIX });
  void app.register(tasksRoutes, { prefix: API_PREFIX });
  void app.register(clientPortalRoutes, { prefix: API_PREFIX });
  void app.register(customerPortalRoutes, { prefix: API_PREFIX });
  void app.register(signOffRoutes, { prefix: API_PREFIX });
  void app.register(whatsappRoutes, { prefix: API_PREFIX });
  void app.register(whatsappPublicRoutes, { prefix: API_PREFIX });
  void app.register(documentsRoutes, { prefix: API_PREFIX });
  void app.register(gstRoutes, { prefix: API_PREFIX });
  void app.register(gstPlatformRoutes, { prefix: API_PREFIX });
  void app.register(tdsRoutes, { prefix: API_PREFIX });
  void app.register(importsRoutes, { prefix: API_PREFIX });
  void app.register(exportsRoutes, { prefix: API_PREFIX });
  void app.register(brandingRoutes, { prefix: API_PREFIX });
  void app.register(brandingPublicRoutes, { prefix: API_PREFIX });
  void app.register(platformAnalyticsRoutes, { prefix: API_PREFIX });
  void app.register(platformAdminRoutes, { prefix: API_PREFIX });
  void app.register(partnersRoutes, { prefix: API_PREFIX });
  void app.register(supportAccessRoutes, { prefix: API_PREFIX });
  void app.register(subscriptionsRoutes, { prefix: API_PREFIX });
  void app.register(billingPublicRoutes, { prefix: API_PREFIX });
  void app.register(websiteLeadsRoutes, { prefix: API_PREFIX });
  // Specialist features: each answers 409 until the company switches it on.
  void app.register(fixedAssetsRoutes, { prefix: API_PREFIX });
  void app.register(loansRoutes, { prefix: API_PREFIX });
  void app.register(smallSuppliersRoutes, { prefix: API_PREFIX });
  void app.register(noticesRoutes, { prefix: API_PREFIX });
  void app.register(gstAdvancesRoutes, { prefix: API_PREFIX });
  void app.register(ewayBillsRoutes, { prefix: API_PREFIX });
  void app.register(einvoicesRoutes, { prefix: API_PREFIX });
  void app.register(gstConnectRoutes, { prefix: API_PREFIX });
  void app.register(gstConnectAdminRoutes, { prefix: API_PREFIX });
  void app.register(lateInterestRoutes, { prefix: API_PREFIX });
  void app.register(cashPlanRoutes, { prefix: API_PREFIX });
  void app.register(crmRoutes, { prefix: API_PREFIX });
  void app.register(payrollRoutes, { prefix: API_PREFIX });
  void app.register(projectsRoutes, { prefix: API_PREFIX });
  void app.register(procurementRoutes, { prefix: API_PREFIX });
  void app.register(manufacturingRoutes, { prefix: API_PREFIX });
  void app.register(jobWorkRoutes, { prefix: API_PREFIX });
  void app.register(tradingAccountsRoutes, { prefix: API_PREFIX });
  void app.register(sharesRoutes, { prefix: API_PREFIX });
  void app.register(marketYardRoutes, { prefix: API_PREFIX });
  void app.register(posRoutes, { prefix: API_PREFIX });
  void app.register(onlineSalesRoutes, { prefix: API_PREFIX });
  void app.register(multicurrencyRoutes, { prefix: API_PREFIX });

  return app;
}
