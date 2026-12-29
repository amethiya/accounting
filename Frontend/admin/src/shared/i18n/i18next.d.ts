import 'i18next';

import type ai from './locales/en/ai.json';
import type audit from './locales/en/audit.json';
import type auth from './locales/en/auth.json';
import type backups from './locales/en/backups.json';
import type brand from './locales/en/brand.json';
import type branding from './locales/en/branding.json';
import type common from './locales/en/common.json';
import type customers from './locales/en/customers.json';
import type dashboard from './locales/en/dashboard.json';
import type enums from './locales/en/enums.json';
import type featureSearch from './locales/en/featureSearch.json';
import type errors from './locales/en/errors.json';
import type gstConnection from './locales/en/gstConnection.json';
import type gstRules from './locales/en/gstRules.json';
import type partners from './locales/en/partners.json';
import type people from './locales/en/people.json';
import type plans from './locales/en/plans.json';
import type referral from './locales/en/referral.json';
import type retention from './locales/en/retention.json';
import type shell from './locales/en/shell.json';
import type support from './locales/en/support.json';
import type ui from './locales/en/ui.json';
import type validation from './locales/en/validation.json';
import type websiteLeads from './locales/en/websiteLeads.json';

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
      branding: typeof branding;
      shell: typeof shell;
      partners: typeof partners;
      people: typeof people;
      support: typeof support;
      retention: typeof retention;
      backups: typeof backups;
      gstConnection: typeof gstConnection;
      gstRules: typeof gstRules;
      plans: typeof plans;
      referral: typeof referral;
      ai: typeof ai;
      audit: typeof audit;
      auth: typeof auth;
      customers: typeof customers;
      dashboard: typeof dashboard;
      featureSearch: typeof featureSearch;
      websiteLeads: typeof websiteLeads;
    };
  }
}
