import 'i18next';

import type accounting from './locales/en/accounting.json';
import type audit from './locales/en/audit.json';
import type auth from './locales/en/auth.json';
import type banking from './locales/en/banking.json';
import type assistant from './locales/en/assistant.json';
import type budgets from './locales/en/budgets.json';
import type roles from './locales/en/roles.json';
import type groupReports from './locales/en/groupReports.json';
import type bookImport from './locales/en/bookImport.json';
import type billing from './locales/en/billing.json';
import type brand from './locales/en/brand.json';
import type company from './locales/en/company.json';
import type common from './locales/en/common.json';
import type dashboard from './locales/en/dashboard.json';
import type enums from './locales/en/enums.json';
import type errors from './locales/en/errors.json';
import type inventory from './locales/en/inventory.json';
import type masters from './locales/en/masters.json';
import type notifications from './locales/en/notifications.json';
import type practice from './locales/en/practice.json';
import type files from './locales/en/files.json';
import type gst from './locales/en/gst.json';
import type tds from './locales/en/tds.json';
import type featureSearch from './locales/en/featureSearch.json';
import type expenses from './locales/en/expenses.json';
import type purchase from './locales/en/purchase.json';
import type reports from './locales/en/reports.json';
import type requests from './locales/en/requests.json';
import type review from './locales/en/review.json';
import type sales from './locales/en/sales.json';
import type settings from './locales/en/settings.json';
import type shell from './locales/en/shell.json';
import type statement from './locales/en/statement.json';
import type tasks from './locales/en/tasks.json';
import type assets from './locales/en/assets.json';
import type loans from './locales/en/loans.json';
import type leads from './locales/en/leads.json';
import type payroll from './locales/en/payroll.json';
import type projects from './locales/en/projects.json';
import type ui from './locales/en/ui.json';
import type users from './locales/en/users.json';
import type validation from './locales/en/validation.json';
import type yearEnd from './locales/en/yearEnd.json';

/** Typed keys (T-0501 B): `t('shell:nav.mastres')` fails typecheck. Type-only imports, so
 * no JSON ships from here; the files themselves load lazily through `init.ts`. */
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common';
    resources: {
      common: typeof common;
      errors: typeof errors;
      validation: typeof validation;
      enums: typeof enums;
      ui: typeof ui;
      brand: typeof brand;
      shell: typeof shell;
      auth: typeof auth;
      dashboard: typeof dashboard;
      masters: typeof masters;
      notifications: typeof notifications;
      practice: typeof practice;
      statement: typeof statement;
      accounting: typeof accounting;
      users: typeof users;
      company: typeof company;
      settings: typeof settings;
      review: typeof review;
      inventory: typeof inventory;
      sales: typeof sales;
      expenses: typeof expenses;
      purchase: typeof purchase;
      banking: typeof banking;
      billing: typeof billing;
      featureSearch: typeof featureSearch;
      reports: typeof reports;
      gst: typeof gst;
      files: typeof files;
      tds: typeof tds;
      bookImport: typeof bookImport;
      requests: typeof requests;
      assistant: typeof assistant;
      budgets: typeof budgets;
      roles: typeof roles;
      groupReports: typeof groupReports;
      audit: typeof audit;
      projects: typeof projects;
      payroll: typeof payroll;
      leads: typeof leads;
      loans: typeof loans;
      yearEnd: typeof yearEnd;
      tasks: typeof tasks;
      assets: typeof assets;
    };
  }
}
