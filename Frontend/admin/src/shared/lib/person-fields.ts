import { createInvitationBody } from '@books/shared';

import { i18n } from '../i18n/index.js';

export interface PersonFields {
  fullName: string;
  email: string;
  phone: string;
}
export type PersonErrors = Partial<Record<keyof PersonFields, string>>;

export const EMPTY_PERSON: PersonFields = { fullName: '', email: '', phone: '' };

/** Checks the person part of an invitation with the API's own rules, worded for the form. */
export function checkPerson(person: PersonFields): PersonErrors {
  const errors: PersonErrors = {};
  for (const field of ['fullName', 'email', 'phone'] as const) {
    if (createInvitationBody.shape[field].safeParse(person[field].trim()).success) continue;
    errors[field] = person[field].trim() === '' ? i18n.t('validation:code.REQUIRED') : i18n.t(`partners:person.invalid.${field}`);
  }
  return errors;
}

export function trimPerson(person: PersonFields): PersonFields {
  return { fullName: person.fullName.trim(), email: person.email.trim(), phone: person.phone.trim() };
}
