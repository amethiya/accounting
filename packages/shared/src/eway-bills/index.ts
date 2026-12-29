import { z } from 'zod';

import { indianStateCode } from './states.js';
import { gstConnectStatus, governmentNumberSource } from '../gst-connect/index.js';
import { pincodeShape } from '../masters/parties.js';
import { activeStatus, isoDay, moneyOrZero, optionalDay, optionalId, optionalPhone, optionalText, recordName, recordVersion } from '../module-common/index.js';
import { listQuery, paginated } from '../pagination.js';
import { VALIDATION_CODES } from '../validation-codes.js';

/**
 * T-6706 - e-way bills. The app keeps the transport details, writes the portal's bulk-upload file and stores the number
 * that comes back. T-7101: a company that uses the direct connection gets the number without the file.
 */
export const EWAY_BILL_MODES = ['road', 'rail', 'air', 'ship'] as const;
export const ewayBillMode = z.enum(EWAY_BILL_MODES);
export type EwayBillMode = z.infer<typeof ewayBillMode>;

/** Why goods move on a delivery challan. An invoice is always a supply. */
export const EWAY_BILL_REASONS = ['job_work', 'own_use', 'exhibition', 'line_sales', 'recipient_unknown', 'others'] as const;
export const ewayBillReason = z.enum(EWAY_BILL_REASONS);
export type EwayBillReason = z.infer<typeof ewayBillReason>;

/** `needed`: over the limit with nothing saved. `ready`: details saved. `done`: has its number. `not_needed`: within the limit. */
export const EWAY_BILL_STATUSES = ['needed', 'ready', 'done', 'not_needed'] as const;
export const ewayBillStatus = z.enum(EWAY_BILL_STATUSES);
export type EwayBillStatus = z.infer<typeof ewayBillStatus>;

/** What the portal would refuse. The file leaves such a document out until it is fixed. */
export const EWAY_BILL_PROBLEMS = ['hsn_missing', 'number_too_long', 'export'] as const;
export const ewayBillProblem = z.enum(EWAY_BILL_PROBLEMS);
export type EwayBillProblem = z.infer<typeof ewayBillProblem>;

export const ewayBillDocType = z.enum(['sales_invoice', 'delivery_challan']);
export type EwayBillDocType = z.infer<typeof ewayBillDocType>;

/** The most documents one file may carry. */
export const EWAY_BILL_FILE_MAX = 200;
/** The longest road distance the portal accepts, in km. */
export const EWAY_BILL_MAX_KM = 4000;

const money = z.string();
const required = (v: string | null | undefined): boolean => !!v;

// ---------------------------------------------------------------- lists the user keeps

export const ewayPlaceBody = z
  .object({
    name: recordName(100),
    address: recordName(240),
    place: recordName(50),
    pincode: pincodeShape,
    stateCode: indianStateCode,
    /** The address on the GST registration. Goods leaving from anywhere else are marked "dispatched from another place". */
    registered: z.boolean().default(false),
    isDefault: z.boolean().default(false),
    status: activeStatus.default('active'),
  })
  .strict();
export type EwayPlaceBody = z.input<typeof ewayPlaceBody>;
export const ewayPlace = z.object({
  id: z.string().uuid(),
  name: z.string(),
  address: z.string(),
  place: z.string(),
  pincode: z.string(),
  stateCode: z.string(),
  registered: z.boolean(),
  isDefault: z.boolean(),
  status: activeStatus,
  version: z.number().int(),
});
export type EwayPlace = z.infer<typeof ewayPlace>;
export const ewayPlaceUpdateBody = ewayPlaceBody.extend({ version: recordVersion });
export type EwayPlaceUpdateBody = z.infer<typeof ewayPlaceUpdateBody>;

export const ewayTransporterBody = z
  .object({
    name: recordName(100),
    /** The transporter's GSTIN, or the enrolment number of one who has no GSTIN. */
    transporterId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).trim().toUpperCase().regex(/^\d{2}[A-Z0-9]{13}$/, VALIDATION_CODES.GSTIN_INVALID),
    phone: optionalPhone,
    status: activeStatus.default('active'),
  })
  .strict();
export type EwayTransporterBody = z.input<typeof ewayTransporterBody>;
export const ewayTransporter = z.object({ id: z.string().uuid(), name: z.string(), transporterId: z.string(), phone: z.string().nullable(), status: activeStatus, version: z.number().int() });
export type EwayTransporter = z.infer<typeof ewayTransporter>;
export const ewayTransporterUpdateBody = ewayTransporterBody.extend({ version: recordVersion });
export type EwayTransporterUpdateBody = z.infer<typeof ewayTransporterUpdateBody>;

export const ewaySettingsBody = z.object({ ownStateLimit: moneyOrZero.nullable() }).strict();
export type EwaySettingsBody = z.infer<typeof ewaySettingsBody>;
/** Everything the drawer and the setup need in one read. */
export const ewaySetup = z.object({
  places: z.array(ewayPlace),
  transporters: z.array(ewayTransporter),
  /** The national limit today. */
  limit: money,
  /** The company's own limit for goods that stay inside its state; null uses the national one. */
  ownStateLimit: money.nullable(),
  /** The company's own address, to start the first dispatch address from. */
  company: z.object({ address: z.string(), place: z.string(), pincode: z.string(), stateCode: z.string() }),
  connection: gstConnectStatus,
});
export type EwaySetup = z.infer<typeof ewaySetup>;

// ---------------------------------------------------------------- details of one document

export const ewayBillBody = z
  .object({
    placeId: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).uuid(VALIDATION_CODES.REQUIRED),
    toAddress: recordName(240),
    toPlace: recordName(50),
    toPincode: pincodeShape,
    toStateCode: indianStateCode,
    reason: ewayBillReason.nullable().default(null),
    reasonText: optionalText(20),
    mode: ewayBillMode,
    /** 0 lets the portal work the distance out from the two PIN codes. */
    distanceKm: z.coerce.number({ invalid_type_error: VALIDATION_CODES.REQUIRED }).int(VALIDATION_CODES.TOO_SMALL).min(0, VALIDATION_CODES.TOO_SMALL).max(EWAY_BILL_MAX_KM, { message: VALIDATION_CODES.TOO_LARGE }),
    transporterId: optionalId,
    transportDocNumber: optionalText(15),
    transportDocDate: optionalDay,
    vehicleNumber: z
      .string()
      .transform((v) => v.replace(/[\s-]/g, '').toUpperCase())
      .refine((v) => v === '' || /^[A-Z0-9]{7,15}$/.test(v), VALIDATION_CODES.FORMAT_INVALID)
      .nullable()
      .default(null)
      .transform((v) => v || null),
    overDimensional: z.boolean().default(false),
    /** The saved version, or null the first time. */
    version: recordVersion.nullable().default(null),
  })
  .strict()
  .superRefine((b, ctx) => {
    const need = (path: string) => ctx.addIssue({ code: 'custom', path: [path], message: VALIDATION_CODES.REQUIRED });
    // By road the vehicle may come later, but then a transporter must be named to add it.
    if (b.mode === 'road' && !required(b.vehicleNumber) && !required(b.transporterId)) need('vehicleNumber');
    if (b.mode !== 'road' && !required(b.transportDocNumber)) need('transportDocNumber');
    if (b.mode !== 'road' && !required(b.transportDocDate)) need('transportDocDate');
    if (b.reason === 'others' && !required(b.reasonText)) need('reasonText');
  });
export type EwayBillInput = z.input<typeof ewayBillBody>;
export type EwayBillBody = z.infer<typeof ewayBillBody>;

export const ewayBillNumberBody = z
  .object({
    number: z.string({ invalid_type_error: VALIDATION_CODES.REQUIRED }).transform((v) => v.replace(/\s/g, '')).pipe(z.string().regex(/^\d{12}$/, VALIDATION_CODES.FORMAT_INVALID)),
    date: isoDay,
    validUntil: optionalDay,
    version: recordVersion,
  })
  .strict()
  .refine((b) => !b.validUntil || b.validUntil >= b.date, { path: ['validUntil'], message: VALIDATION_CODES.DATE_INVALID });
export type EwayBillNumberBody = z.infer<typeof ewayBillNumberBody>;

const vehicleNumber = z
  .string({ invalid_type_error: VALIDATION_CODES.REQUIRED })
  .transform((v) => v.replace(/[\s-]/g, '').toUpperCase())
  .refine((v) => /^[A-Z0-9]{7,15}$/.test(v), VALIDATION_CODES.FORMAT_INVALID);
/** Why another vehicle carries the goods, in the government's four words. `first` when none was given before. */
export const EWAY_VEHICLE_REASONS = ['first', 'breakdown', 'transshipment', 'others'] as const;
export const ewayVehicleReason = z.enum(EWAY_VEHICLE_REASONS);
export type EwayVehicleReason = z.infer<typeof ewayVehicleReason>;
/** A vehicle added or changed after the number was made. */
export const ewayVehicleBody = z
  .object({ vehicleNumber, fromPlace: recordName(50), fromStateCode: indianStateCode, reason: ewayVehicleReason, remark: recordName(50), version: recordVersion })
  .strict();
export type EwayVehicleBody = z.infer<typeof ewayVehicleBody>;

export const ewayBill = z.object({
  id: z.string().uuid(),
  placeId: z.string().uuid(),
  placeName: z.string(),
  toAddress: z.string(),
  toPlace: z.string(),
  toPincode: z.string(),
  toStateCode: z.string(),
  reason: ewayBillReason.nullable(),
  reasonText: z.string().nullable(),
  mode: ewayBillMode,
  distanceKm: z.number().int(),
  transporterId: z.string().uuid().nullable(),
  transporterName: z.string().nullable(),
  transportDocNumber: z.string().nullable(),
  transportDocDate: z.string().nullable(),
  vehicleNumber: z.string().nullable(),
  overDimensional: z.boolean(),
  number: z.string().nullable(),
  date: z.string().nullable(),
  validUntil: z.string().nullable(),
  source: governmentNumberSource,
  /** The number is for practice only: goods must not travel on it. */
  practice: z.boolean(),
  /** When it was last put in a file. */
  fileMadeAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  version: z.number().int(),
});
export type EwayBill = z.infer<typeof ewayBill>;

const row = {
  documentId: z.string().uuid(),
  docType: ewayBillDocType,
  number: z.string().nullable(),
  date: z.string(),
  customerName: z.string(),
  customerGstin: z.string().nullable(),
  toStateCode: z.string(),
  /** Goods with their tax, which is what the limit looks at. */
  value: money,
  status: ewayBillStatus,
  problems: z.array(ewayBillProblem),
};
export const ewayBillRow = z.object({ ...row, ewayNumber: z.string().nullable(), validUntil: z.string().nullable(), vehicleNumber: z.string().nullable(), fileMadeAt: z.string().nullable(), practice: z.boolean() });
export type EwayBillRow = z.infer<typeof ewayBillRow>;

export const ewayBillListQuery = listQuery
  .pick({ page: true, pageSize: true })
  .extend({ from: isoDay, to: isoDay, docType: ewayBillDocType.default('sales_invoice'), status: ewayBillStatus.optional(), search: z.string().trim().max(100).optional() })
  .refine((q) => q.from <= q.to && Date.parse(q.to) - Date.parse(q.from) <= 366 * 86_400_000, { path: ['to'], message: VALIDATION_CODES.DATE_INVALID });
export type EwayBillListQuery = z.infer<typeof ewayBillListQuery>;
export const ewayBillListResponse = paginated(ewayBillRow).extend({ counts: z.object({ needed: z.number().int(), ready: z.number().int(), done: z.number().int(), not_needed: z.number().int() }) });
export type EwayBillListResponse = z.infer<typeof ewayBillListResponse>;

export const ewayBillDetail = z.object({
  ...row,
  /** The live details, if saved. */
  bill: ewayBill.nullable(),
  /** T-7101: an invoice that needs an e-invoice gets that first; the government refuses its e-way bill otherwise. */
  einvoiceFirst: z.boolean(),
  /** What the form starts from the first time: the ship-to address, else the customer's. */
  suggested: z.object({ toAddress: z.string(), toPlace: z.string(), toPincode: z.string(), toStateCode: z.string() }),
  /** Cancelled ones, newest first. */
  history: z.array(ewayBill),
});
export type EwayBillDetail = z.infer<typeof ewayBillDetail>;

export const ewayBillFileQuery = z.object({
  ids: z
    .string()
    .transform((v) => [...new Set(v.split(','))])
    .pipe(z.array(z.string().uuid()).min(1).max(EWAY_BILL_FILE_MAX)),
});
export type EwayBillFileQuery = z.infer<typeof ewayBillFileQuery>;
