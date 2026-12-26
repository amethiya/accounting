import { costCentreResponse, createCostCentreBody, createItemGroupBody, itemGroupResponse, listCostCentresQuery, listItemGroupsQuery, updateCostCentreBody, updateItemGroupBody } from '@books/shared';
import type { FastifyRequest } from 'fastify';

import { createBankAccountBody, bankAccountResponse, listBankAccountsQuery, updateBankAccountBody } from './masters.bank-accounts.schema.js';
import { createExpenseCategoryBody, expenseCategoryResponse, listExpenseCategoriesQuery, updateExpenseCategoryBody } from './masters.expense-categories.schema.js';
import { createHsnCodeBody, hsnCodeResponse, listHsnCodesQuery, updateHsnCodeBody } from './masters.hsn-codes.schema.js';
import { assertItemRateWriteAllowed, presentItemForRequest } from './masters.items.controller.js';
import { createItemBody, itemResponse, listItemsQuery, updateItemBody } from './masters.items.schema.js';
import { createLedgerGroupBody, ledgerGroupResponse, listLedgerGroupsQuery, updateLedgerGroupBody } from './masters.ledger-groups.schema.js';
import { createLedgerBody, ledgerResponse, listLedgersQuery, updateLedgerBody } from './masters.ledgers.schema.js';
import { createPartyBody, listPartiesQuery, partyResponse, updatePartyBody } from './masters.parties.schema.js';
import { registerMasterResource } from './masters.resource.js';
import * as service from './masters.service.js';
import { createTaxRateBody, listTaxRatesQuery, taxRateResponse, updateTaxRateBody } from './masters.tax-rates.schema.js';
import { callerPermissions } from '../../common/caller-permissions.js';
import { AppError } from '../../common/errors.js';
import type { FastifyPluginAsyncZod } from '../../common/http.js';

/**
 * Registers all 40 masters routes (T-0301) — five per resource, across the
 * eight resources, all under `/api/v1/masters`. Every `permissions` object
 * below is written out literally at the call site (never defaulted or
 * inferred by `registerMasterResource` — see that file's doc comment), so
 * T-0207's `onRoute` enumeration sees a real declaration per route.
 *
 * All eight resolve against `company` scope only — `masters.view` /
 * `.create` / `.edit` / `.delete`, already seeded for all 16 roles by
 * `db/seeds/permission-matrix.ts` (not modified here — T-0301 scope-out).
 * The `COMPANY_REQUIRED` guard and the RLS `WITH CHECK` underneath are what
 * actually stop a platform-scoped caller with no active company; the
 * permission key alone is necessary, never sufficient.
 */
const MASTERS_PERMISSIONS = {
  view: 'masters.view',
  create: 'masters.create',
  edit: 'masters.edit',
  delete: 'masters.delete',
} as const;

/**
 * How the books are set up (accounts, GST rates, bank accounts, HSN codes, cost centres, categories) belongs to whoever
 * keeps the books. A business that only enters its own bills and customers for an accountant (`hasPortalLook`) holds the
 * masters keys for customers, suppliers and items, so these also ask for `accounting.create`.
 */
const BOOKKEEPER_ONLY = {
  async authorizeWrite(request: FastifyRequest): Promise<void> {
    if (!(await callerPermissions(request)).has('accounting.create')) throw new AppError('RBAC_PERMISSION_MISSING', { permission: 'accounting.create' });
  },
};

export const mastersRoutes: FastifyPluginAsyncZod = async (app) => {
  registerMasterResource(app, {
    path: 'ledger-groups',
    responseSchema: ledgerGroupResponse,
    listQuerySchema: listLedgerGroupsQuery,
    createBodySchema: createLedgerGroupBody,
    updateBodySchema: updateLedgerGroupBody,
    permissions: MASTERS_PERMISSIONS,
    fieldRules: BOOKKEEPER_ONLY,
    ops: {
      list: service.listLedgerGroups,
      get: service.getLedgerGroup,
      create: service.createLedgerGroup,
      update: service.updateLedgerGroup,
      setStatus: service.setLedgerGroupStatus,
    },
  });

  registerMasterResource(app, {
    path: 'ledgers',
    responseSchema: ledgerResponse,
    listQuerySchema: listLedgersQuery,
    createBodySchema: createLedgerBody,
    updateBodySchema: updateLedgerBody,
    permissions: MASTERS_PERMISSIONS,
    fieldRules: BOOKKEEPER_ONLY,
    ops: {
      list: service.listLedgers,
      get: service.getLedger,
      create: service.createLedger,
      update: service.updateLedger,
      setStatus: service.setLedgerStatus,
    },
  });

  registerMasterResource(app, {
    path: 'parties',
    responseSchema: partyResponse,
    listQuerySchema: listPartiesQuery,
    createBodySchema: createPartyBody,
    updateBodySchema: updatePartyBody,
    permissions: MASTERS_PERMISSIONS,
    ops: {
      list: service.listParties,
      get: service.getParty,
      create: service.createParty,
      update: service.updateParty,
      setStatus: service.setPartyStatus,
    },
  });

  registerMasterResource(app, {
    path: 'items',
    responseSchema: itemResponse,
    listQuerySchema: listItemsQuery,
    createBodySchema: createItemBody,
    updateBodySchema: updateItemBody,
    permissions: MASTERS_PERMISSIONS,
    // T-1209: rates are hidden from, and refused from, callers without the value permissions.
    fieldRules: { present: presentItemForRequest, authorizeWrite: assertItemRateWriteAllowed },
    ops: {
      list: service.listItems,
      get: service.getItem,
      create: service.createItem,
      update: service.updateItem,
      setStatus: service.setItemStatus,
    },
  });

  registerMasterResource(app, {
    path: 'item-groups',
    responseSchema: itemGroupResponse,
    listQuerySchema: listItemGroupsQuery,
    createBodySchema: createItemGroupBody,
    updateBodySchema: updateItemGroupBody,
    permissions: MASTERS_PERMISSIONS,
    ops: {
      list: service.listItemGroups,
      get: service.getItemGroup,
      create: service.createItemGroup,
      update: service.updateItemGroup,
      setStatus: service.setItemGroupStatus,
    },
  });

  registerMasterResource(app, {
    path: 'bank-accounts',
    responseSchema: bankAccountResponse,
    listQuerySchema: listBankAccountsQuery,
    createBodySchema: createBankAccountBody,
    updateBodySchema: updateBankAccountBody,
    permissions: MASTERS_PERMISSIONS,
    fieldRules: BOOKKEEPER_ONLY,
    ops: {
      list: service.listBankAccounts,
      get: service.getBankAccount,
      create: service.createBankAccount,
      update: service.updateBankAccount,
      setStatus: service.setBankAccountStatus,
    },
  });

  registerMasterResource(app, {
    path: 'tax-rates',
    responseSchema: taxRateResponse,
    listQuerySchema: listTaxRatesQuery,
    createBodySchema: createTaxRateBody,
    updateBodySchema: updateTaxRateBody,
    permissions: MASTERS_PERMISSIONS,
    fieldRules: BOOKKEEPER_ONLY,
    ops: {
      list: service.listTaxRates,
      get: service.getTaxRate,
      create: service.createTaxRate,
      update: service.updateTaxRate,
      setStatus: service.setTaxRateStatus,
    },
  });

  registerMasterResource(app, {
    path: 'hsn-codes',
    responseSchema: hsnCodeResponse,
    listQuerySchema: listHsnCodesQuery,
    createBodySchema: createHsnCodeBody,
    updateBodySchema: updateHsnCodeBody,
    permissions: MASTERS_PERMISSIONS,
    fieldRules: BOOKKEEPER_ONLY,
    ops: {
      list: service.listHsnCodes,
      get: service.getHsnCode,
      create: service.createHsnCode,
      update: service.updateHsnCode,
      setStatus: service.setHsnCodeStatus,
    },
  });

  registerMasterResource(app, {
    path: 'cost-centres',
    responseSchema: costCentreResponse,
    listQuerySchema: listCostCentresQuery,
    createBodySchema: createCostCentreBody,
    updateBodySchema: updateCostCentreBody,
    permissions: MASTERS_PERMISSIONS,
    fieldRules: BOOKKEEPER_ONLY,
    ops: {
      list: service.listCostCentres,
      get: service.getCostCentre,
      create: service.createCostCentre,
      update: service.updateCostCentre,
      setStatus: service.setCostCentreStatus,
    },
  });

  registerMasterResource(app, {
    path: 'expense-categories',
    responseSchema: expenseCategoryResponse,
    listQuerySchema: listExpenseCategoriesQuery,
    createBodySchema: createExpenseCategoryBody,
    updateBodySchema: updateExpenseCategoryBody,
    permissions: MASTERS_PERMISSIONS,
    fieldRules: BOOKKEEPER_ONLY,
    ops: {
      list: service.listExpenseCategories,
      get: service.getExpenseCategory,
      create: service.createExpenseCategory,
      update: service.updateExpenseCategory,
      setStatus: service.setExpenseCategoryStatus,
    },
  });
};
