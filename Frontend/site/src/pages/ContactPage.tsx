import { WEBSITE_LEAD_CONSENT_VERSION, websiteLeadAudience, websiteLeadCreate } from '@books/shared';
import type { WebsiteLeadAudience } from '@books/shared';
import { CircleCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';

import { submitLead } from '../shared/api/leads.js';
import { cn } from '../shared/lib/cn.js';
import { useLocale } from '../shared/lib/useLocale.js';
import { buttonClass } from '../shared/ui/button.js';
import { PageIntro } from '../shared/ui/PageIntro.js';

type Field = 'name' | 'email' | 'phone' | 'organisation' | 'message' | 'consent';
type State = { kind: 'idle' | 'sending' } | { kind: 'done'; email: string } | { kind: 'error'; reason: 'fix' | 'limited' | 'failed' };

const FIELDS: Field[] = ['name', 'email', 'phone', 'organisation', 'message', 'consent'];
const NEXT = ['n1', 'n2', 'n3'] as const;
const AUDIENCES = websiteLeadAudience.options;
const inputClass = (bad: boolean) => cn('w-full rounded-md border bg-surface px-4 py-3 text-body text-text', bad ? 'border-danger' : 'border-border-strong');

function errorKey(field: Field, code: string): 'required' | 'email' | 'phone' | 'tooLong' | 'consent' | 'other' {
  if (field === 'consent') return 'consent';
  if (code === 'EMAIL_INVALID') return 'email';
  if (code === 'PHONE_INVALID') return 'phone';
  if (code === 'TOO_LONG') return 'tooLong';
  return code === 'REQUIRED' ? 'required' : 'other';
}

function Labelled({ id, label, optional, error, children }: { id: Field; label: string; optional?: string; error?: string | undefined; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-md font-semibold">
        {label}
        {optional ? <span className="font-normal text-text-muted">{` (${optional})`}</span> : null}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function DemoForm() {
  const { t } = useTranslation('pages');
  const { locale, to } = useLocale();
  const [params] = useSearchParams();
  const [audience, setAudience] = useState<WebsiteLeadAudience>('business');
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [state, setState] = useState<State>({ kind: 'idle' });
  const done = useRef<HTMLHeadingElement>(null);

  // After hydration: the prerendered page cannot know the query string.
  const wanted = params.get('for');
  // The code of the customer whose link brought the visitor here.
  const referralCode = params.get('ref')?.slice(0, 40);
  useEffect(() => {
    const parsed = websiteLeadAudience.safeParse(wanted);
    if (parsed.success) setAudience(parsed.data);
  }, [wanted]);
  useEffect(() => {
    if (state.kind === 'done') done.current?.focus();
  }, [state.kind]);

  const fail = (found: Partial<Record<Field, string>>) => {
    setErrors(found);
    const first = FIELDS.find((f) => found[f] !== undefined);
    if (first) document.getElementById(first)?.focus();
  };

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (state.kind === 'sending') return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '');
    const body = {
      audience,
      name: text('name'),
      email: text('email'),
      phone: text('phone'),
      organisation: text('organisation'),
      message: text('message'),
      website: text('website'),
      locale,
      ...(referralCode ? { referralCode } : {}),
      consent: form.get('consent') === 'on',
      consentVersion: WEBSITE_LEAD_CONSENT_VERSION,
    };
    const checked = websiteLeadCreate.safeParse(body);
    if (!checked.success) {
      const found: Partial<Record<Field, string>> = {};
      for (const issue of checked.error.issues) {
        const field = FIELDS.find((f) => f === issue.path[0]);
        if (field) found[field] ??= issue.message;
      }
      setState({ kind: 'error', reason: 'fix' });
      fail(found);
      return;
    }
    setErrors({});
    setState({ kind: 'sending' });
    const result = await submitLead({ ...body, consent: true });
    if (result.ok) {
      setState({ kind: 'done', email: checked.data.email });
      return;
    }
    const found = Object.fromEntries(FIELDS.filter((f) => result.fields[f] !== undefined).map((f) => [f, result.fields[f] ?? '']));
    setState({ kind: 'error', reason: Object.keys(found).length > 0 ? 'fix' : result.reason });
    fail(found);
  }

  if (state.kind === 'done') {
    return (
      <div className="rounded-lg border border-border bg-success-subtle p-8">
        <CircleCheck className="h-10 w-10 text-success" aria-hidden="true" />
        <h2 ref={done} tabIndex={-1} className="mt-4 text-h3 font-semibold outline-none">
          {t('contact.form.doneTitle')}
        </h2>
        <p className="mt-2 break-words text-body text-text-muted">{t('contact.form.doneBody', { email: state.email })}</p>
      </div>
    );
  }

  const perField = <T,>(make: (field: Field) => T) => Object.fromEntries(FIELDS.map((f) => [f, make(f)])) as Record<Field, T>;
  const messages = perField((f) => (errors[f] === undefined ? undefined : t(`contact.form.error.${errorKey(f, errors[f] ?? '')}`)));
  const aria = perField((f) => ({ id: f, name: f, 'aria-invalid': errors[f] !== undefined, ...(errors[f] === undefined ? {} : { 'aria-describedby': `${f}-error` }) }));
  const optional = t('contact.form.optional');

  return (
    // The server and the shared schema decide what is valid, so the browser's own bubbles stay off.
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-6">
      <fieldset>
        <legend className="mb-2 text-md font-semibold">{t('contact.form.audience')}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {AUDIENCES.map((id) => (
            <label
              key={id}
              className={cn(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-4 py-3 text-md font-medium',
                audience === id ? 'border-primary bg-primary-subtle' : 'border-border-strong',
              )}
            >
              <input type="radio" name="audience" value={id} checked={audience === id} onChange={() => setAudience(id)} className="h-4 w-4 shrink-0 accent-primary" />
              {t(`contact.form.${id}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-6 sm:grid-cols-2">
        <Labelled id="name" label={t('contact.form.name')} error={messages.name}>
          <input {...aria.name} autoComplete="name" className={inputClass(errors.name !== undefined)} />
        </Labelled>
        <Labelled id="email" label={t('contact.form.email')} error={messages.email}>
          <input {...aria.email} type="email" autoComplete="email" className={inputClass(errors.email !== undefined)} />
        </Labelled>
        <Labelled id="phone" label={t('contact.form.phone')} optional={optional} error={messages.phone}>
          <input {...aria.phone} type="tel" autoComplete="tel" className={inputClass(errors.phone !== undefined)} />
        </Labelled>
        <Labelled id="organisation" label={t('contact.form.organisation')} optional={optional} error={messages.organisation}>
          <input {...aria.organisation} autoComplete="organization" className={inputClass(errors.organisation !== undefined)} />
        </Labelled>
      </div>
      <Labelled id="message" label={t('contact.form.message')} optional={optional} error={messages.message}>
        <textarea {...aria.message} rows={4} className={inputClass(errors.message !== undefined)} />
      </Labelled>
      {/* Hidden from people and screen readers. Scripts that fill every field give themselves away. */}
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <label htmlFor="website">{t('contact.form.trap')}</label>
        <input id="website" name="website" tabIndex={-1} autoComplete="off" />
      </div>
      <div>
        <label className="flex items-start gap-3 text-md">
          <input {...aria.consent} type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-primary" />
          <span>{t('contact.form.consent')}</span>
        </label>
        {errors.consent !== undefined ? (
          <p id="consent-error" className="mt-1.5 text-sm font-medium text-danger">
            {messages.consent}
          </p>
        ) : null}
        <Link to={to('privacy')} className="ml-8 mt-1 inline-flex min-h-10 items-center text-md text-primary underline">
          {t('contact.form.privacy')}
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={state.kind === 'sending'} className={buttonClass('primary')}>
          {state.kind === 'sending' ? t('contact.form.sending') : t('contact.form.send')}
        </button>
        <p role="alert" className="text-md font-medium text-danger">
          {state.kind === 'error' ? t(`contact.form.${state.reason}`) : null}
        </p>
      </div>
    </form>
  );
}

export function ContactPage() {
  const { t } = useTranslation('pages');
  return (
    <>
      <PageIntro title={t('contact.title')} lead={t('contact.lead')} />
      <div className="page grid gap-14 pb-20 md:pb-28 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <DemoForm />
        <aside>
          <h2 className="text-h3 font-semibold">{t('contact.next')}</h2>
          <ol className="mt-4 flex flex-col">
            {NEXT.map((id, i) => (
              <li key={id} className="flex gap-4 border-t border-border py-4 text-body">
                <span className="font-semibold tabular-nums text-primary">{i + 1}</span>
                {t(`contact.${id}`)}
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </>
  );
}
