import { createInvitationBody } from '@books/shared';

import { i18n } from '../i18n/index.js';

export interface PersonFields {
  fullName: string;
  email: string;
  phone: string;
}
export type PersonErrors = Partial<Record<keyof PersonFields, string>>;

export const EMPTY_PERSON: PersonFields = { fullName: '', email: '', phone: '' };

/** What is wrong with one of the three, by the API's own rules, or nothing when it is fine. */
export function personProblem(field: keyof PersonFields, value: string): string | undefined {
  if (createInvitationBody.shape[field].safeParse(value.trim()).success) return undefined;
  return value.trim() === '' ? i18n.t('validation:code.REQUIRED') : i18n.t(`people:person.invalid.${field}`);
}

/** Checks the person part of an invitation with the API's own rules, worded for the form. */
export function checkPerson(person: PersonFields): PersonErrors {
  const errors: PersonErrors = {};
  for (const field of ['fullName', 'email', 'phone'] as const) {
    const problem = personProblem(field, person[field]);
    if (problem) errors[field] = problem;
  }
  return errors;
}

export function trimPerson(person: PersonFields): PersonFields {
  return { fullName: person.fullName.trim(), email: person.email.trim(), phone: person.phone.trim() };
}
