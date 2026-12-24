import { paginated } from '@books/shared';
import { z } from 'zod';

import * as controller from './accounting.controller.js';
import {
  accountingSettingsView,
  createVoucherBody,
  dayBookQuery,
  dayBookResponse,
  expectedVersionBody,
  financialYearView,
  idParams,
  ledgerBalancesQuery,
  ledgerBalancesResponse,
  ledgerIdParams,
  ledgerStatementQuery,
  ledgerStatementResponse,
  reverseVoucherBody,
  setBooksStartBody,
  setPeriodLockBody,
  trialBalanceQuery,
  trialBalanceResponse,
  updateVoucherBody,
  voidVoucherBody,
  voucherDetailView,
  voucherListQuery,
  voucherSummaryView,
  voucherVersionView,
  voucherWriteView,
} from './accounting.schema.js';
import { accountingYearEndPracticeRoutes } from './accounting.year-end.practice.routes.js';
import { accountingYearEndRoutes } from './accounting.year-end.routes.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * The accounting API (T-0802), all under `/api/v1/accounting`. Every
 * `requiredPermission` is written out literally at the call site (never
 * defaulted), so T-0207's `onRoute` enumeration sees a real declaration per
 * route. All resolve against the admitting assignment's set for the
 * `X-Company-Id` company. The `COMPANY_REQUIRED` guard is a `preValidation`
 * hook so a company-less caller gets 403 before any body is parsed, and RLS
 * sits underneath. No route takes a company id from the client.
 *
 * Two routes check a second key in the controller: `POST /vouchers` with
 * `post: true` and `PUT /vouchers/:id` on a posted voucher both need
 * `accounting.approve` as well.
 */
export const accountingRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ['accounting'];
  const preValidation = controller.companyGuard;
  await app.register(accountingYearEndRoutes);
  await app.register(accountingYearEndPracticeRoutes);

  // ------------------------------------------------------------- vouchers

  app.get(
    '/accounting/vouchers',
    {
      config: { requiredPermission: 'accounting.view' },
      preValidation,
      schema: { tags, querystring: voucherListQuery, response: { 200: paginated(voucherSummaryView) } },
    },
    controller.listVouchers,
  );

  app.get(
    '/accounting/vouchers/:id',
    {
      config: { requiredPermission: 'accounting.view' },
      preValidation,
      schema: { tags, params: idParams, response: { 200: voucherDetailView } },
    },
    controller.getVoucher,
  );

  app.get(
    '/accounting/vouchers/:id/history',
    {
      config: { requiredPermission: 'accounting.view' },
      preValidation,
      schema: { tags, params: idParams, response: { 200: z.array(voucherVersionView) } },
    },
    controller.getHistory,
  );

  app.post(
    '/accounting/vouchers',
    {
      config: { requiredPermission: 'accounting.create' },
      preValidation,
      schema: { tags, body: createVoucherBody, response: { 200: voucherWriteView, 201: voucherWriteView } },
    },
    controller.createVoucher,
  );

  app.put(
    '/accounting/vouchers/:id',
    {
      config: { requiredPermission: 'accounting.edit' },
      preValidation,
      schema: { tags, params: idParams, body: updateVoucherBody, response: { 200: voucherWriteView } },
    },
    controller.updateVoucher,
  );

  app.post(
    '/accounting/vouchers/:id/post',
    {
      config: { requiredPermission: 'accounting.approve' },
      preValidation,
      schema: { tags, params: idParams, body: expectedVersionBody, response: { 200: voucherWriteView } },
    },
    controller.postDraft,
  );

  app.post(
    '/accounting/vouchers/:id/discard',
    {
      config: { requiredPermission: 'accounting.edit' },
      preValidation,
      schema: { tags, params: idParams, body: expectedVersionBody, response: { 200: voucherWriteView } },
    },
    controller.discardDraft,
  );

  app.post(
    '/accounting/vouchers/:id/void',
    {
      config: { requiredPermission: 'accounting.delete' },
      preValidation,
      schema: { tags, params: idParams, body: voidVoucherBody, response: { 200: voucherWriteView } },
    },
    controller.voidVoucher,
  );

  app.post(
    '/accounting/vouchers/:id/reverse',
    {
      config: { requiredPermission: 'accounting.delete' },
      preValidation,
      schema: { tags, params: idParams, body: reverseVoucherBody, response: { 200: voucherWriteView, 201: voucherWriteView } },
    },
    controller.reverseVoucher,
  );

  // ------------------------------------------------- years and settings

  app.get(
    '/accounting/financial-years',
    {
      config: { requiredPermission: 'accounting.view' },
      preValidation,
      schema: { tags, response: { 200: z.array(financialYearView) } },
    },
    controller.listFinancialYears,
  );

  app.get(
    '/accounting/settings',
    {
      config: { requiredPermission: 'accounting.view' },
      preValidation,
      schema: { tags, response: { 200: accountingSettingsView } },
    },
    controller.getSettings,
  );

  app.put(
    '/accounting/settings/books-start',
    {
      config: { requiredPermission: 'accounting.approve' },
      preValidation,
      schema: { tags, body: setBooksStartBody, response: { 200: accountingSettingsView } },
    },
    controller.setBooksStart,
  );

  // Q-ACC-02 A: locking and unlocking both need `accounting.approve`. There is no database guard on
  // `locked_through`, so this declaration is the guard.
  app.put(
    '/accounting/settings/period-lock',
    {
      config: { requiredPermission: 'accounting.approve' },
      preValidation,
      schema: { tags, body: setPeriodLockBody, response: { 200: accountingSettingsView } },
    },
    controller.setPeriodLock,
  );

  // ----------------------------------------------------------- the books

  app.get(
    '/accounting/day-book',
    {
      config: { requiredPermission: 'accounting.view' },
      preValidation,
      schema: { tags, querystring: dayBookQuery, response: { 200: dayBookResponse } },
    },
    controller.getDayBook,
  );

  // D4: profit figures. `reports.view` here; the handler also needs PROFIT_FIGURE_KEYS (Q-RPT-01 A), which Operator and Article lack.
  app.get(
    '/accounting/ledgers/:ledgerId/statement',
    {
      config: { requiredPermission: 'reports.view' },
      preValidation,
      schema: { tags, params: ledgerIdParams, querystring: ledgerStatementQuery, response: { 200: ledgerStatementResponse } },
    },
    controller.getLedgerStatement,
  );

  app.get(
    '/accounting/ledger-balances',
    {
      config: { requiredPermission: 'reports.view' },
      preValidation,
      schema: { tags, querystring: ledgerBalancesQuery, response: { 200: ledgerBalancesResponse } },
    },
    controller.getLedgerBalances,
  );

  app.get(
    '/accounting/trial-balance',
    {
      config: { requiredPermission: 'reports.view' },
      preValidation,
      schema: { tags, querystring: trialBalanceQuery, response: { 200: trialBalanceResponse } },
    },
    controller.getTrialBalance,
  );
};
