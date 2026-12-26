import { INDIAN_STATES, type BankingDocumentDetail, type VoucherDetailView } from '@books/shared';

import { letterheadHtml, metaHtml, pageHtml, type PrintedPage, type PrintedSender } from './printing.layout.js';
import type { Letterhead } from './printing.service.js';
import { signatureBlock, signatureHtml, type SignatureBlock } from './printing.signature.js';
import { amountInWords } from '../../lib/amount-in-words.js';
import { formatAmount, formatDate, formatRupees } from '../../lib/format.js';
import { html, type Raw } from '../../lib/html.js';

/** T-6508: the printed page of a receipt, payment, contra or any other voucher. Built from what the owning module returned; no database here. */
export interface Slip extends PrintedPage {
  number: string | null;
  from: PrintedSender;
  issued: boolean;
  meta: Array<{ label: string; value: string }>;
  /** Who paid or was paid, and which account the money went through. */
  sides: Array<{ label: string; value: string }>;
  amount: string;
  words: string;
  table: { head: string[]; rows: string[][]; total: string[] | null } | null;
  narration: string | null;
  preparedBy: string;
  receiver: boolean;
  signature: SignatureBlock | null;
  footer: string | null;
}

const UNDER_REVIEW = new Set(['submitted', 'returned']);

interface Head {
  number: string | null;
  status: string;
  review?: { state: string } | null | undefined;
}

function watermarkOf({ t, print }: Letterhead, doc: Head): string | null {
  if (doc.status === 'voided') return t('watermark.cancelled');
  if (doc.status === 'bounced') return t('watermark.bounced');
  if (doc.number === null) return t('watermark.draft');
  return print.watermarkPendingReview && doc.review && UNDER_REVIEW.has(doc.review.state) ? t('watermark.pendingReview') : null;
}

function base(head: Letterhead, doc: Head, title: string): Omit<Slip, 'meta' | 'sides' | 'amount' | 'words' | 'table' | 'narration' | 'preparedBy' | 'receiver'> {
  const { t, profile, print } = head;
  const issued = doc.number !== null && doc.status === 'posted' && !(doc.review && UNDER_REVIEW.has(doc.review.state));
  const state = INDIAN_STATES.find((s) => s.code === profile.stateCode);
  const name = profile.legalName ?? profile.name;
  return {
    number: doc.number,
    t,
    locale: head.locale,
    brand: head.brand,
    paper: print.paperSize === 'a5' ? 'A5' : 'A4',
    title,
    watermark: watermarkOf(head, doc),
    logoDataUri: head.logoDataUri,
    from: {
      name,
      addressLines: [profile.addressLine1, profile.addressLine2, [profile.city, profile.pincode].filter(Boolean).join(' ')].filter((l): l is string => Boolean(l)),
      gstin: profile.gstin,
      stateText: state ? `${state.name} (${state.code})` : null,
      pan: profile.pan,
      phone: profile.phone,
      email: profile.email,
    },
    issued,
    signature: print.showSignature ? signatureBlock({ t, company: name, label: print.signatoryLabel, signing: head.signing, issued }) : null,
    footer: print.footer,
  };
}

const filled = (rows: Array<[string, string | null | undefined]>): Slip['meta'] => rows.flatMap(([label, value]) => (value ? [{ label, value }] : []));

export function bankingSlip(head: Letterhead, doc: BankingDocumentDetail): Slip {
  const { t } = head;
  const { docType, cheque } = doc;
  const bank = doc.cashBankLedger.name;
  const onAccount = Number(doc.onAccountAmount) > 0;
  return {
    ...base(head, doc, t(`title.voucher.${docType}`)),
    meta: filled([
      [t('slip.number'), doc.number],
      [t('label.date'), formatDate(doc.date)],
      [t('slip.mode'), t(`slip.instrument.${doc.instrument}`)],
      [t('slip.chequeNumber'), cheque?.number],
      [t('slip.chequeDate'), cheque && formatDate(cheque.date)],
      [t('slip.chequeBank'), cheque?.bank],
      [t('slip.reference'), doc.instrumentReference ?? doc.reference],
    ]),
    sides: filled(
      docType === 'contra'
        ? [[t('slip.fromAccount'), bank], [t('slip.toAccount'), doc.contraTo?.name]]
        : [[t(docType === 'receipt' ? 'slip.receivedFrom' : 'slip.paidTo'), doc.counterparty?.name], [t(docType === 'receipt' ? 'slip.receivedIn' : 'slip.paidFrom'), bank]],
    ),
    amount: formatRupees(doc.amount),
    words: amountInWords(doc.amount),
    table: doc.allocations.length
      ? {
          head: [t('slip.against'), t('label.date'), t('slip.amount')],
          rows: [
            ...doc.allocations.map((a) => [a.number, formatDate(a.date), formatAmount(a.amount)]),
            ...(onAccount ? [[t('slip.onAccount'), '', formatAmount(doc.onAccountAmount)]] : []),
          ],
          total: null,
        }
      : null,
    narration: doc.narration,
    preparedBy: doc.createdBy.name,
    receiver: docType === 'payment',
  };
}

export function voucherSlip(head: Letterhead, voucher: VoucherDetailView): Slip {
  const { t } = head;
  const money = (v: string): string => (Number(v) > 0 ? formatAmount(v) : '');
  return {
    ...base(head, voucher, t(`title.voucher.${voucher.type}`)),
    meta: filled([
      [t('slip.number'), voucher.number],
      [t('label.date'), formatDate(voucher.date)],
      [t('slip.reference'), voucher.reference],
      [t('slip.referenceDate'), voucher.referenceDate && formatDate(voucher.referenceDate)],
    ]),
    sides: [],
    amount: formatRupees(voucher.amount),
    words: amountInWords(voucher.amount),
    table: {
      head: [t('slip.ledger'), t('slip.debit'), t('slip.credit')],
      rows: voucher.lines.map((l) => [l.narration ? `${l.ledger.name}\n${l.narration}` : l.ledger.name, money(l.debit), money(l.credit)]),
      total: [t('slip.total'), formatAmount(voucher.amount), formatAmount(voucher.amount)],
    },
    narration: voucher.narration,
    preparedBy: voucher.createdBy.fullName,
    receiver: voucher.type === 'payment',
  };
}

function tableHtml({ head, rows, total }: NonNullable<Slip['table']>): Raw {
  const cells = (row: string[]): Raw[] => row.map((c, i) => html`<td class="${i === 0 ? 'left item pre' : ''}">${c}</td>`);
  return html`<table class="lines"><thead><tr>${head.map((h, i) => html`<th class="${i === 0 ? 'left' : ''}">${h}</th>`)}</tr></thead>
    <tbody>${rows.map((r) => html`<tr>${cells(r)}</tr>`)}${total ? html`<tr><td class="left"><strong>${total[0]}</strong></td>${total.slice(1).map((c) => html`<td><strong>${c}</strong></td>`)}</tr>` : ''}</tbody></table>`;
}

export function slipHtml(m: Slip): string {
  const { t } = m;
  const line = (label: string, name = ''): Raw => html`<div class="signature left"><div>${name}</div><div class="space"></div><div class="line">${label}</div></div>`;
  return pageHtml(
    m,
    html`${letterheadHtml(m, m.from)}
  <div class="grid">
    <div class="box">${metaHtml(m.meta)}</div>
    ${m.sides.length ? html`<div class="box">${metaHtml(m.sides)}</div>` : ''}
  </div>
  <div class="slip-amount"><span>${t('slip.amount')}</span><span class="value">${m.amount}</span></div>
  <div class="words"><strong>${t('amountInWords')}:</strong> ${m.words}</div>
  ${m.table ? tableHtml(m.table) : ''}
  ${m.narration ? html`<div class="box" style="margin-top:8px"><h3>${t('slip.narration')}</h3><div class="pre">${m.narration}</div></div>` : ''}
  <div class="signs">
    ${line(t('slip.preparedBy'), m.preparedBy)}
    ${m.receiver ? line(t('signature.receiver')) : ''}
    ${m.signature ? signatureHtml(m.signature) : ''}
  </div>
  ${m.footer ? html`<div class="footer-note pre">${m.footer}</div>` : ''}`,
  );
}
