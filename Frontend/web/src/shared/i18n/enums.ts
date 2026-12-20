import type {
  AllocationEffect,
  ClientRequestKind,
  ClientRequestSide,
  ClientRequestStatus,
  BankingDocStatus,
  BankingDocType,
  BankingInstrument,
  ChequeRegisterStatus,
  ReconMatch,
  CompanyEntityType,
  CompanyFeatureKey,
  CreditNoteKind,
  DebitNoteKind,
  DrCr,
  ExpensePaymentMode,
  ExpenseStatus,
  FileType,
  GstAatoBand,
  GstItcBasis,
  GstReturnFrequency,
  GstSupplyCategory,
  Gstr1Section,
  Gst2bUploadStatus,
  GstReturnStatus,
  ItcIgnoreReason,
  ItcMatchStatus,
  ReadinessCode,
  ReadinessSeverity,
  HsnKind,
  InventoryDocStatus,
  InvitationStatus,
  ItemType,
  LedgerNature,
  MemberStatus,
  PaperSize,
  PartyType,
  PurchaseDocStatus,
  PurchaseItcEligibility,
  RecurringPauseReason,
  RecurringStatus,
  RecurringUnit,
  ReviewDocumentType,
  ReviewEventKind,
  ReviewPolicy,
  ReviewState,
  SalesDocStatus,
  SalesTaxRegime,
  SettlementStatus,
  StatementBalanceCheck,
  StatementChannel,
  StatementMappingOrigin,
  StatementPostSkipReason,
  StatementSide,
  StatementUploadStatus,
  StockAdjustmentReason,
  StockDirection,
  StockMovementKind,
  ValuationMethod,
  VoucherStatus,
  VoucherType,
  VoucherVersionEvent,
} from '@books/shared';

import type enumsEn from './locales/en/enums.json';

/** Wire values per shared enum, keyed by the `enums` namespace's first segment (T-0503 key rule 4). */
export interface EnumValues {
  partyType: PartyType;
  ledgerNature: LedgerNature;
  drCr: DrCr;
  itemType: ItemType;
  hsnKind: HsnKind;
  masterStatusValue: 'active' | 'inactive';
  statementUploadStatus: StatementUploadStatus;
  statementChannel: StatementChannel;
  statementSide: StatementSide;
  fileType: FileType;
  statementBalanceCheck: StatementBalanceCheck;
  statementMappingOrigin: StatementMappingOrigin;
  statementTxnFlag: 'low_confidence' | 'balance_mismatch' | 'duplicate';
  statementPostSkipReason: StatementPostSkipReason;
  statementPostChange: 'count' | 'totals' | 'rows';
  memberStatus: MemberStatus;
  invitationStatus: InvitationStatus;
  companyEntityType: CompanyEntityType;
  currency: 'INR';
  accountStatus: 'invited' | 'active' | 'suspended' | 'disabled';
  voucherType: VoucherType;
  voucherStatus: VoucherStatus;
  voucherEvent: VoucherVersionEvent;
  reviewPolicy: ReviewPolicy;
  reviewDocumentType: ReviewDocumentType;
  reviewState: ReviewState;
  reviewEventKind: ReviewEventKind;
  companyFeature: CompanyFeatureKey;
  paperSize: PaperSize;
  stockMovementKind: StockMovementKind;
  stockAdjustmentReason: StockAdjustmentReason;
  stockDirection: StockDirection;
  inventoryDocStatus: InventoryDocStatus;
  valuationMethod: ValuationMethod;
  /** Sales document status plus the two review-derived display states (T-1311 D2). */
  salesDocStatus: SalesDocStatus | 'pending_review' | 'returned';
  taxRegime: SalesTaxRegime;
  creditNoteKind: CreditNoteKind;
  debitNoteKind: DebitNoteKind;
  recurringStatus: RecurringStatus;
  recurringUnit: RecurringUnit;
  recurringPauseReason: RecurringPauseReason;
  /** Purchase document status plus the two review-derived display states (T-1411 D2). */
  purchaseDocStatus: PurchaseDocStatus | 'pending_review' | 'returned';
  itcEligibility: PurchaseItcEligibility;
  /** A purchase order's fulfilment, computed by the server (T-1404 D4). */
  purchaseDerivedStatus: 'open' | 'partial' | 'billed' | 'closed';
  /** Expense status plus the two review-derived display states (T-1511 D2). */
  expenseStatus: ExpenseStatus | 'pending_review' | 'returned';
  /** Paid now or payable later (T-1504). */
  expensePaymentMode: ExpensePaymentMode;
  /** Banking document status plus the two review-derived display states (T-1611 D2). */
  bankingDocStatus: BankingDocStatus | 'pending_review' | 'returned';
  bankingInstrument: BankingInstrument;
  bankingDocType: BankingDocType;
  bankingAllocationEffect: AllocationEffect;
  settlementStatus: SettlementStatus;
  /** A cheque's derived register status (T-1611 D7; the register itself is T-1613). */
  chequeRegisterStatus: ChequeRegisterStatus;
  /** How a reconciliation match was made, `statement_posting` being the implicit one (T-1614 D2). */
  reconMatchMethod: ReconMatch['method'];
  /** Client requests (T-1811 D10): kind, status, and whose turn it is worded from each side's point of view. */
  clientRequestKind: ClientRequestKind;
  clientRequestStatus: ClientRequestStatus;
  clientRequestWaitingOn: ClientRequestSide;
  clientRequestWaitingOnForClient: ClientRequestSide;
  clientRequestWaitingOnForPractice: ClientRequestSide;
  /** GST (T-1911 D8): how a 0 % supply is reported, the filing choices, and the readiness checks. */
  gstSupplyCategory: GstSupplyCategory;
  gstReturnFrequency: GstReturnFrequency;
  gstItcBasis: GstItcBasis;
  gstAatoBand: GstAatoBand;
  gstReadinessCode: ReadinessCode;
  gstReadinessSeverity: ReadinessSeverity;
  gstr1Section: Gstr1Section;
  /** GSTR-2B ITC match (T-1913 D9). */
  itcMatchStatus: ItcMatchStatus;
  itcIgnoreReason: ItcIgnoreReason;
  gst2bUploadStatus: Gst2bUploadStatus;
  gstReturnStatus: GstReturnStatus;
  /** Where a unit's UQC came from. */
  gstUqcSource: 'mapping' | 'code' | 'alias' | 'fallback';
}
export type EnumName = keyof EnumValues;

/** Every enum has a label for every wire value in the English file, or typecheck fails. */
export const enumCoverage: { [N in EnumName]: Record<EnumValues[N], string> } = {} as Pick<typeof enumsEn, EnumName>;

/** Any `t` (the Masters screens use a three-namespace one); the lookup is by a runtime key. */
export type AnyT = (...args: never[]) => unknown;
type DynamicT = (key: string, options?: object) => string;

/** The translated label of an enum value; `context: 'long'` picks the `<value>_long` wording where one exists. A value the file has no entry for renders as the raw value. */
export function enumLabel<N extends EnumName>(t: AnyT, name: N, value: EnumValues[N], context?: 'long'): string {
  return (t as unknown as DynamicT)(`enums:${name}.${value}`, {
    defaultValue: String(value),
    ...(context ? { context } : {}),
  });
}

/** A state name by its GST code. A code outside the list (a future import) renders as the raw code. */
export function stateName(t: AnyT, stateCode: string): string {
  return (t as unknown as DynamicT)(`enums:indianState.${stateCode}`, { defaultValue: stateCode });
}
