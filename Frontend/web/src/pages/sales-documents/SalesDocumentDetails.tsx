import type { SalesDocumentDetail } from '@books/shared';
import { Link } from 'react-router-dom';

import { KIND_KEY } from './salesDocumentKind.js';
import { DerivedStatusChip, DocumentNumber, DocumentSummaryCard, SALES_SEGMENT_TYPES, salesDocumentPath } from '../../entities/sales-document/index.js';
import type { SalesOrderLikeType } from '../../shared/api/sales.js';
import { stateName, useSalesTranslation } from '../../shared/i18n/index.js';
import { formatDate, formatDateTime } from '../../shared/lib/dates.js';
import { compareMoney, formatMoney, formatPercent, formatQuantity, formatRate, subMoney, sumMoney } from '../../shared/lib/money.js';
import { statusTone } from '../../shared/lib/status-tone.js';
import { DescriptionList, SectionCard, StatusChip } from '../../shared/ui/index.js';
import { SalesTotalsPanel } from '../../widgets/sales-document-entry/index.js';

const LINK_CLASS = 'font-medium text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const TABLE = 'w-full border-collapse text-sm';
const dash = '—';

/** Quantity still open on a line: what was ordered less what the live documents made from it carry (never below zero). */
function remainingOf(quantity: string | null, fulfilled: string | null): string | null {
  if (quantity === null) return null;
  const left = subMoney(quantity, fulfilled ?? '0');
  return compareMoney(left, '0') === 1 ? left : '0';
}

/** The header card of a quotation, order or challan: customer and GSTIN, dates, amount and the outcome chip. */
export function SalesDocumentSummary({ doc, type }: { doc: SalesDocumentDetail; type: SalesOrderLikeType }) {
  const { t } = useSalesTranslation();
  const snap = doc.customerSnapshot;
  return (
    <DocumentSummaryCard
      party={{ name: snap.name, gstin: snap.gstin }}
      facts={[
        { label: t('sales:invoice.field.number'), value: <DocumentNumber number={doc.number} /> },
        { label: t(`sales:entry.dateOf.${type}`), value: <span className="tabular-nums">{formatDate(doc.date)}</span> },
        ...(type === 'quotation' || type === 'proforma_invoice' ? [{ label: t('sales:entry.validUntil'), value: doc.validUntil ? <span className="tabular-nums">{formatDate(doc.validUntil)}</span> : dash }] : []),
      ]}
      amount={formatMoney(doc.totals.grandTotal)}
      settlement={doc.status === 'issued' || doc.derivedStatus ? <DerivedStatusChip type={type} value={doc.derivedStatus} /> : undefined}
    />
  );
}

/**
 * The read view of a quotation, order or challan (T-1312 D3, D4): header facts, the outcome or fulfilment chip, the
 * line table with Fulfilled and Remaining once the document is issued, the source tag of each converted line, links
 * to the documents it came from and went to, and the totals. Cost or margin never appears (the API never sends it).
 */
export function SalesDocumentDetails({ doc, type }: { doc: SalesDocumentDetail; type: SalesOrderLikeType }) {
  const { t } = useSalesTranslation();
  const k = KIND_KEY[type];
  const half = doc.stateHalfLabel === 'UTGST' ? t('sales:totals.utgst') : t('sales:totals.sgst');
  const inter = doc.taxRegime === 'inter';
  const snap = doc.customerSnapshot;
  const challan = type === 'delivery_challan';
  const showProgress = doc.status === 'issued';
  return (
    <div className="flex flex-col gap-6">
      <SectionCard title={t('sales:summary.details')}>
        <DescriptionList
          items={[
            ...(snap.billingAddress ? [{ label: t('sales:invoice.field.customer'), value: <span className="whitespace-pre-line">{snap.billingAddress}</span> }] : []),
            {
              label: t('sales:invoice.field.placeOfSupply'),
              value: (
                <span>
                  {stateName(t, doc.placeOfSupply)} ({doc.placeOfSupply})
                  <span className="ml-2 text-xs text-text-muted">{inter ? t('sales:invoice.regime.inter') : t('sales:invoice.regime.intra')}</span>
                </span>
              ),
            },
            ...(doc.shipTo && (doc.shipTo.name || doc.shipTo.address || doc.shipTo.stateCode)
              ? [
                  {
                    label: t('sales:invoice.field.shipTo'),
                    value: (
                      <span className="flex flex-col">
                        {doc.shipTo.name ? <span>{doc.shipTo.name}</span> : null}
                        {doc.shipTo.address ? <span className="whitespace-pre-line text-xs text-text-muted">{doc.shipTo.address}</span> : null}
                        {doc.shipTo.stateCode ? <span className="text-xs text-text-muted">{stateName(t, doc.shipTo.stateCode)}</span> : null}
                      </span>
                    ),
                  },
                ]
              : []),
            { label: t('sales:invoice.field.pricesIncludeTax'), value: doc.pricesIncludeTax ? t('sales:invoice.yes') : t('sales:invoice.no') },
            ...(doc.customerReference
              ? [{ label: t('sales:invoice.field.customerReference'), value: `${doc.customerReference}${doc.customerReferenceDate ? ` · ${formatDate(doc.customerReferenceDate)}` : ''}` }]
              : []),
            ...(challan && doc.godown ? [{ label: t('sales:entry.dispatchGodown'), value: doc.godown.name }] : []),
            ...(type === 'sales_order' && doc.closedAt
              ? [{ label: t('sales:order.field.closed'), value: `${formatDateTime(doc.closedAt)}${doc.closeReason ? ` · ${doc.closeReason}` : ''}` }]
              : []),
            ...(doc.agent ? [{ label: t('sales:agent.field'), value: t('sales:agent.withRate', { name: doc.agent.name, percent: doc.agent.commissionPercent }) }] : []),
            { label: t('sales:invoice.field.createdBy'), value: doc.createdBy.name },
            { label: t(`sales:${k}.field.issuedAt`), value: doc.issuedAt ? <span className="tabular-nums">{formatDateTime(doc.issuedAt)}</span> : dash },
          ]}
        />
        <Links doc={doc} />
      </SectionCard>

      <SectionCard title={t('sales:summary.items')} className="overflow-hidden" bodyClassName="p-0">
        <div className="overflow-x-auto">
        <table className={`${TABLE} ${showProgress ? 'min-w-[66rem]' : 'min-w-[56rem]'}`}>
          <caption className="sr-only">{t(`sales:entry.grid.labelOf.${type}`)}</caption>
          <thead className="bg-header text-xs font-semibold text-header-foreground">
            <tr>
              <th scope="col" className="w-10 px-3 py-2 text-center font-medium">
                {t('sales:entry.grid.number')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('sales:entry.grid.item')}
              </th>
              <th scope="col" className="px-3 py-2 text-left font-medium">
                {t('sales:entry.grid.hsn')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.quantity')}
              </th>
              {showProgress ? (
                <>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t(`sales:${k}.col.fulfilled`)}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t('sales:view.remaining')}
                  </th>
                </>
              ) : null}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.rate')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.discount')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.taxable')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.gst')}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {inter ? t('sales:totals.igst') : `${t('sales:totals.cgst')} + ${half}`}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                {t('sales:entry.grid.total')}
              </th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((line) => {
              const tax = sumMoney([line.cgstAmount, line.sgstAmount, line.igstAmount, line.cessAmount]);
              const remaining = remainingOf(line.quantity, line.fulfilledQuantity);
              return (
                <tr key={line.id} className="border-t border-border align-top">
                  <td className="px-3 py-2 text-center text-xs tabular-nums text-text-subtle">{line.lineNo}</td>
                  <td className="px-3 py-2">
                    <Link to={`/inventory/stock/${line.item.id}`} className={LINK_CLASS}>
                      {line.item.name}
                    </Link>
                    {line.description ? <span className="block text-xs text-text-muted">{line.description}</span> : null}
                    {line.godown ? <span className="block text-xs text-text-subtle">{line.godown.name}</span> : null}
                    {line.source ? (
                      <span className="block text-xs text-text-muted">
                        {line.source.docType in SALES_SEGMENT_TYPES ? (
                          <Link to={salesDocumentPath(line.source.docType as keyof typeof SALES_SEGMENT_TYPES, line.source.documentId)} className={LINK_CLASS}>
                            {t('sales:entry.grid.fromSource', { number: line.source.number ?? t('sales:list.draft') })}
                          </Link>
                        ) : (
                          t('sales:entry.grid.fromSource', { number: line.source.number ?? '' })
                        )}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{line.hsnCode ?? dash}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{line.quantity ? `${formatQuantity(line.quantity)} ${line.item.unit}` : dash}</td>
                  {showProgress ? (
                    <>
                      <td className="px-3 py-2 text-right tabular-nums">{line.quantity ? formatQuantity(line.fulfilledQuantity ?? '0') : dash}</td>
                      <td className="px-3 py-2 text-right font-medium tabular-nums">{remaining !== null ? formatQuantity(remaining) : dash}</td>
                    </>
                  ) : null}
                  <td className="px-3 py-2 text-right tabular-nums">{line.rate ? formatRate(line.rate) : dash}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {line.discount ? (line.discount.kind === 'percent' ? formatPercent(line.discount.value) : formatMoney(line.discountAmount)) : dash}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(line.taxableAmount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatPercent(line.taxRate.rate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMoney(tax)}</td>
                  <td className="px-3 py-2 text-right font-medium tabular-nums">{formatMoney(line.lineTotal)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </SectionCard>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {doc.notes || doc.terms ? (
          <SectionCard title={t('sales:summary.notesTerms')}>
            <div className="flex flex-col gap-3 text-sm">
              {doc.notes ? (
                <div>
                  <p className="font-medium text-text">{t('sales:entry.notes')}</p>
                  <p className="whitespace-pre-line text-text-muted">{doc.notes}</p>
                </div>
              ) : null}
              {doc.terms ? (
                <div>
                  <p className="font-medium text-text">{t('sales:entry.terms')}</p>
                  <p className="whitespace-pre-line text-text-muted">{doc.terms}</p>
                </div>
              ) : null}
            </div>
          </SectionCard>
        ) : (
          <div aria-hidden="true" className="hidden lg:block" />
        )}
        <SalesTotalsPanel totals={doc.totals} regime={doc.taxRegime} stateHalfLabel={doc.stateHalfLabel} breakup={doc.breakup} />
      </div>
    </div>
  );
}

/** The documents this one was made from and the ones made from it, each a link with its status. */
function Links({ doc }: { doc: SalesDocumentDetail }) {
  const { t } = useSalesTranslation();
  if (doc.links.targets.length === 0 && doc.links.sources.length === 0) return null;
  const linkTo = (docType: string, id: string): string | null => (docType in SALES_SEGMENT_TYPES ? salesDocumentPath(docType as keyof typeof SALES_SEGMENT_TYPES, id) : null);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-border pt-3 text-sm">
      {doc.links.sources.map((source) => {
        const to = linkTo(source.docType, source.id);
        return (
          <span key={source.id} className="inline-flex items-center gap-1 text-text-muted">
            {t('sales:view.madeFrom')} {t(`sales:invoice.links.target.${source.docType}`)}{' '}
            {to ? (
              <Link to={to} className={LINK_CLASS}>
                {source.number ?? t('sales:list.draft')}
              </Link>
            ) : (
              <span className="font-medium text-text">{source.number ?? t('sales:list.draft')}</span>
            )}
          </span>
        );
      })}
      {doc.links.targets.map((target) => {
        const to = linkTo(target.docType, target.id);
        return (
          <span key={target.id} className="inline-flex items-center gap-1 text-text-muted">
            {t(`sales:invoice.links.target.${target.docType}`)}{' '}
            {to ? (
              <Link to={to} className={LINK_CLASS}>
                {target.number ?? t('sales:list.draft')}
              </Link>
            ) : (
              <span className="font-medium text-text">{target.number ?? t('sales:list.draft')}</span>
            )}
            <StatusChip tone={statusTone('sales', target.status)}>{t(`sales:invoice.links.status.${target.status}`)}</StatusChip>
          </span>
        );
      })}
    </div>
  );
}
