import { z } from 'zod';

import { GstConnectError, type EwayBillMade, type GstProvider } from './gst-connect.types.js';
import type { PortalBill } from '../eway-bills/eway-bills.file.js';

/**
 * ClearTax (docs.cleartax.in, "E-Invoicing API"). E-invoices use its government-compatible calls, which take the
 * government's own JSON. A challan's e-way bill has its own call and its own spelling. Followed from the published pages;
 * not yet tried with a real account.
 */
export interface ClearTaxAccount {
  baseUrl: string;
  key: string;
}
const TIMEOUT_MS = 25_000;
const REASON_NUMBER = { duplicate: '1', mistake: '2', order_cancelled: '3', other: '4' } as const;
const REASON_WORD = { duplicate: 'DUPLICATE', mistake: 'DATA_ENTRY_MISTAKE', order_cancelled: 'ORDER_CANCELLED', other: 'OTHERS' } as const;
const VEHICLE_REASON = { first: 'FIRST_TIME', breakdown: 'BREAKDOWN', transshipment: 'TRANSSHIPMENT', others: 'OTHERS' } as const;
const MODE_WORD = { 1: 'ROAD', 2: 'RAIL', 3: 'AIR', 4: 'SHIP' } as const;
const DOC_TYPE = { INV: 'INV', BIL: 'BOS', CHL: 'CHL' } as const;
const SUB_SUPPLY = { 1: 'SUPPLY', 4: 'JOB_WORK', 5: 'OWN_USE', 8: 'OTH', 10: 'LINES_SALES', 11: 'RECIPIENT_NOT_KNOWN', 12: 'EXHIBITION_OR_FAIRS' } as const;
const ALREADY_CANCELLED = '9999';

const text = z.union([z.string(), z.number()]).transform(String);
const refusal = z.object({ error_code: text.nullish(), error_message: z.string().nullish() }).passthrough();
const made = z.object({ Irn: z.string().regex(/^[0-9a-f]{64}$/i), AckNo: text, AckDt: z.string(), SignedQRCode: z.string().min(1) });
const ewayMade = z.object({ EwbNo: text.pipe(z.string().regex(/^\d{12}$/)), EwbDt: z.string(), EwbValidTill: z.string().nullish() });

/** The clock on these answers is India's: `2026-12-29 14:05:00`, or `29/12/2026 02:05:00 PM`. */
export function indianTime(value: string): Date {
  const iso = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(value.trim());
  const spoken = /^(\d{2})\/(\d{2})\/(\d{4})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?)?/i.exec(value.trim());
  let parts: string[] | null = null;
  if (iso) parts = [iso[1]!, iso[2]!, iso[3]!, iso[4]!, iso[5]!, iso[6] ?? '00'];
  else if (spoken) {
    let hour = Number(spoken[4] ?? 0);
    if (spoken[7]) hour = (hour % 12) + (spoken[7].toUpperCase() === 'PM' ? 12 : 0);
    parts = [spoken[3]!, spoken[2]!, spoken[1]!, String(hour).padStart(2, '0'), spoken[5] ?? '00', spoken[6] ?? '00'];
  }
  const at = parts ? new Date(`${parts[0]}-${parts[1]}-${parts[2]}T${parts[3]}:${parts[4]}:${parts[5]}+05:30`) : new Date(NaN);
  if (Number.isNaN(at.getTime())) throw new GstConnectError('unexpected');
  return at;
}
const indianDay = (value: string): string => new Date(indianTime(value).getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** Every place the documentation puts a refusal, whichever call it was. */
function refusalsOf(body: unknown): { code: string; says: string }[] {
  const found: { code: string; says: string }[] = [];
  const visit = (value: unknown, depth: number): void => {
    if (depth > 6 || value === null || typeof value !== 'object') return;
    if (Array.isArray(value)) return value.forEach((v) => visit(v, depth + 1));
    const one = refusal.safeParse(value);
    if (one.success && one.data.error_message) found.push({ code: one.data.error_code ?? '', says: one.data.error_message });
    for (const [key, v] of Object.entries(value)) if (/error|govt_response/i.test(key)) visit(v, depth + 1);
  };
  visit(body, 0);
  return found;
}

/** The number the government gave this document earlier, in the note that comes with "duplicate". */
function earlierIrn(answer: unknown): string | null {
  const note = z.object({ InfCd: z.string(), Desc: z.object({ Irn: z.string().regex(/^[0-9a-f]{64}$/i) }).passthrough() });
  const { Info, info } = (answer ?? {}) as { Info?: unknown; info?: unknown };
  for (const one of [Info, info].flat()) {
    const read = note.safeParse(one);
    if (read.success && read.data.InfCd.startsWith('DUPIRN')) return read.data.Desc.Irn;
  }
  return null;
}

export function clearTaxProvider({ baseUrl, key }: ClearTaxAccount): GstProvider {
  /** `gstin` is null only when trying the account. */
  async function call(method: 'GET' | 'POST' | 'PUT', path: string, gstin: string | null, body?: unknown): Promise<unknown> {
    let res: Response;
    let raw: string;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'x-cleartax-auth-token': key, 'x-cleartax-product': 'EInvoice', ...(gstin ? { gstin } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: 'error',
      });
      raw = await res.text();
    } catch {
      throw new GstConnectError('unreachable');
    }
    if (res.status === 401 || res.status === 403) throw new GstConnectError('key');
    if (res.status === 429 || res.status >= 500) throw new GstConnectError('busy');
    let answer: unknown;
    try {
      answer = JSON.parse(raw);
    } catch {
      throw new GstConnectError('unexpected');
    }
    // The e-way bill call for challans answers with a list of one.
    return Array.isArray(answer) ? answer[0] : answer;
  }
  /** The answer in the shape expected, or the refusal it carries. */
  function read<T extends z.ZodTypeAny>(shape: T, answer: unknown): z.output<T> {
    const good = shape.safeParse(answer);
    if (good.success) return good.data as z.output<T>;
    const refused = refusalsOf(answer);
    if (refused.length > 0) throw new GstConnectError('refused', refused.map((r) => r.says).join(' ').slice(0, 500));
    throw new GstConnectError('unexpected');
  }
  const ewayAnswer = (a: z.output<typeof ewayMade>): EwayBillMade => ({ number: a.EwbNo, date: indianDay(a.EwbDt), validUntil: a.EwbValidTill ? indianDay(a.EwbValidTill) : null });

  return {
    async makeEinvoice(gstin, invoice) {
      let answer = await call('POST', '/einv/v1/govt/api/Invoice/', gstin, invoice);
      // Made before and the answer got lost: the number exists, so it is fetched instead of refused.
      const earlier = earlierIrn(answer);
      if (!made.safeParse(answer).success && earlier) answer = await call('GET', `/einv/v1/govt/api/Invoice/irn/${earlier}`, gstin);
      const a = read(made, answer);
      return { irn: a.Irn.toLowerCase(), ackNumber: a.AckNo, ackAt: indianTime(a.AckDt), signedQr: a.SignedQRCode };
    },
    async cancelEinvoice(gstin, c) {
      const answer = await call('POST', '/einv/v1/govt/api/Cancel', gstin, { irn: c.irn, CnlRsn: REASON_NUMBER[c.reasonCode], CnlRem: c.reason });
      // Cancelled on the government site by hand, or an earlier answer got lost: the outcome is the one asked for.
      if (refusalsOf(answer).some((r) => r.code === ALREADY_CANCELLED)) return { cancelledAt: new Date() };
      const a = read(z.object({ CancelDate: z.string() }), answer);
      return { cancelledAt: indianTime(a.CancelDate) };
    },
    async makeEwayBill(gstin, bill, irn) {
      if (irn) return ewayAnswer(read(ewayMade, await call('POST', '/einv/v1/govt/api/einvewb/ewaybill', gstin, byIrn(bill, irn))));
      const answer = await call('PUT', '/einv/v3/ewaybill/generate', gstin, withoutIrn(bill));
      const good = z.object({ govt_response: ewayMade }).safeParse(answer);
      return ewayAnswer(good.success ? good.data.govt_response : read(ewayMade, answer));
    },
    async cancelEwayBill(gstin, c) {
      read(z.object({ ewbStatus: z.string().regex(/cancel/i) }), await call('POST', '/einv/v2/eInvoice/ewaybill/cancel', gstin, { ewbNo: Number(c.number), cancelRsnCode: REASON_WORD[c.reasonCode], cancelRmrk: c.reason }));
    },
    async changeVehicle(gstin, c) {
      const a = read(
        z.object({ UpdatedDate: z.string().min(1), ValidUpto: z.string().nullish() }),
        await call('POST', '/einv/v1/ewaybill/update?action=PARTB', gstin, {
          EwbNumber: Number(c.number),
          FromPlace: c.fromPlace,
          FromState: Number(c.fromStateCode),
          ReasonCode: VEHICLE_REASON[c.reason],
          ReasonRemark: c.remark,
          TransMode: MODE_WORD[c.mode],
          VehNo: c.vehicleNumber,
          VehicleType: c.overDimensional ? 'ODC' : 'REGULAR',
          DocumentNumber: c.document.number,
          DocumentType: c.document.type,
          DocumentDate: c.document.date,
        }),
      );
      return { validUntil: a.ValidUpto ? indianDay(a.ValidUpto) : null };
    },
    async tryAccount() {
      // A number that cannot exist: the account works when the answer is a proper "not found".
      const answer = await call('GET', `/einv/v1/govt/api/Invoice/irn/${'0'.repeat(64)}`, null);
      if (answer === null || typeof answer !== 'object') throw new GstConnectError('unexpected');
    },
  };
}

const transport = (b: PortalBill) => ({
  ...(b.transporterId ? { TransId: b.transporterId, TransName: b.transporterName } : {}),
  // Without a vehicle only the transporter is named; the vehicle follows later.
  ...(b.transMode !== 1 || b.vehicleNo ? { TransMode: String(b.transMode) } : {}),
  Distance: b.transDistance,
  ...(b.transDocNo ? { TransDocNo: b.transDocNo } : {}),
  ...(b.transDocDate ? { TransDocDt: b.transDocDate } : {}),
  ...(b.vehicleNo ? { VehNo: b.vehicleNo } : {}),
});
const dispatchedElsewhere = (b: PortalBill): boolean => b.transType === 3 || b.transType === 4;
const from = (b: PortalBill) => ({ Addr1: b.fromAddr1, ...(b.fromAddr2 ? { Addr2: b.fromAddr2 } : {}), Loc: b.fromPlace, Pin: b.fromPincode });

export const byIrn = (b: PortalBill, irn: string) => ({
  Irn: irn,
  ...transport(b),
  ...(b.vehicleNo ? { VehType: b.vehicleType } : {}),
  ...(dispatchedElsewhere(b) ? { DispDtls: { Nm: b.fromTrdName, ...from(b), Stcd: String(b.actualFromStateCode) } } : {}),
});

export function withoutIrn(b: PortalBill) {
  const buyer = { Gstin: b.toGstin, LglNm: b.toTrdName, Addr1: b.toAddr1, ...(b.toAddr2 ? { Addr2: b.toAddr2 } : {}), Loc: b.toPlace, Pin: b.toPincode };
  return {
    DocumentNumber: b.docNo,
    DocumentType: DOC_TYPE[b.docType as keyof typeof DOC_TYPE],
    DocumentDate: b.docDate,
    SupplyType: 'OUTWARD',
    SubSupplyType: SUB_SUPPLY[b.subSupplyType],
    ...(b.subSupplyDesc ? { SubSupplyTypeDesc: b.subSupplyDesc } : {}),
    TransactionType: String(b.transType),
    BuyerDtls: { ...buyer, Stcd: String(b.toStateCode) },
    SellerDtls: { Gstin: b.fromGstin, LglNm: b.fromTrdName, ...from(b), Stcd: String(b.fromStateCode) },
    ...(b.transType === 2 || b.transType === 4 ? { ExpShipDtls: { ...buyer, Stcd: String(b.actualToStateCode) } } : {}),
    ...(dispatchedElsewhere(b) ? { DispDtls: { Gstin: b.fromGstin, LglNm: b.fromTrdName, ...from(b), Stcd: String(b.actualFromStateCode) } } : {}),
    ItemList: b.itemList.map((i) => ({
      ProdName: i.productName,
      ProdDesc: i.productDesc,
      HsnCd: String(i.hsnCode),
      Qty: i.quantity,
      Unit: i.qtyUnit,
      AssAmt: i.taxableAmount,
      CgstRt: i.cgstRate,
      SgstRt: i.sgstRate,
      IgstRt: i.igstRate,
      CesRt: i.cessRate,
    })),
    TotalInvoiceAmount: b.totInvValue,
    TotalAssessableAmount: b.totalValue,
    TotalCgstAmount: b.cgstValue,
    TotalSgstAmount: b.sgstValue,
    TotalIgstAmount: b.igstValue,
    TotalCessAmount: b.cessValue,
    TotalCessNonAdvolAmount: b.TotNonAdvolVal,
    OtherAmount: b.OthValue,
    ...transport(b),
    // This call spells the way of travel out.
    ...(b.transMode !== 1 || b.vehicleNo ? { TransMode: MODE_WORD[b.transMode] } : {}),
    // The page marks the name as needed even when our own vehicle carries the goods.
    TransName: b.transporterName || b.fromTrdName,
    VehType: b.vehicleType === 'O' ? 'ODC' : 'REGULAR',
  };
}
