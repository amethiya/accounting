import {
  inStoreNumber,
  readScaleLabel,
  type BarcodeLookup,
  type BarcodeNumbers,
  type BarcodeNumbersBody,
  type BarcodeSettings,
  type BarcodeSettingsBody,
  type ItemRecord,
} from '@books/shared';
import { Decimal } from 'decimal.js';

import { AUDIT_ACTIONS } from '../../common/audit-contract.js';
import { AppError } from '../../common/errors.js';
import { assertRecordVersion, auditModule, lockOn, one, type ModuleCtx } from '../../common/module-kit.js';
import { presentItem } from '../masters/masters.items.controller.js';
import * as mastersService from '../masters/masters.service.js';

/** Barcodes (T-6604): what a scanned number stands for, how the weighing scale's labels are read, and own numbers for goods that came without one. */

const DEFAULTS: BarcodeSettings = { scaleEnabled: false, scalePrefix: '21', itemDigits: 5, valueDigits: 5, valueKind: 'weight', valueDecimals: 3, version: 0 };

export async function getSettings(ctx: Pick<ModuleCtx, 'client' | 'companyId'>): Promise<BarcodeSettings> {
  const row = await one<BarcodeSettings>(
    ctx,
    `SELECT scale_enabled AS "scaleEnabled", scale_prefix AS "scalePrefix", item_digits AS "itemDigits", value_digits AS "valueDigits",
            value_kind AS "valueKind", value_decimals AS "valueDecimals", version
       FROM barcode_settings WHERE company_id = $1`,
    [ctx.companyId],
  );
  return row ?? DEFAULTS;
}

export async function saveSettings(ctx: ModuleCtx, body: BarcodeSettingsBody): Promise<BarcodeSettings> {
  await lockOn(ctx, 'barcode-settings');
  const before = await getSettings(ctx);
  assertRecordVersion(before.version, body.version);
  await ctx.client.query(
    `INSERT INTO barcode_settings (company_id, scale_enabled, scale_prefix, item_digits, value_digits, value_kind, value_decimals, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (company_id) DO UPDATE SET scale_enabled = EXCLUDED.scale_enabled, scale_prefix = EXCLUDED.scale_prefix, item_digits = EXCLUDED.item_digits,
       value_digits = EXCLUDED.value_digits, value_kind = EXCLUDED.value_kind, value_decimals = EXCLUDED.value_decimals,
       updated_by = EXCLUDED.updated_by, updated_at = now(), version = barcode_settings.version + 1`,
    [ctx.companyId, body.scaleEnabled, body.scalePrefix, body.itemDigits, body.valueDigits, body.valueKind, body.valueDecimals, ctx.actor.userId],
  );
  const { version: _version, ...summary } = body;
  await auditModule(ctx, AUDIT_ACTIONS.INVENTORY_BARCODE_SETTINGS_CHANGED, 'barcode_settings', ctx.companyId, summary);
  return getSettings(ctx);
}

export interface ScannedItem {
  kind: BarcodeLookup['kind'];
  item: ItemRecord;
  unit: string;
  unitFactor: string;
  /** In `unit`. */
  quantity: string;
}

/** An item's price with its GST in, which is what a scale prints. */
async function priceWithTax(ctx: ModuleCtx, item: ItemRecord): Promise<Decimal> {
  const rate = item.taxRateId ? (await mastersService.getTaxRatesByIds(ctx.client, ctx.companyId, [item.taxRateId]))[0] : undefined;
  const percent = new Decimal(rate?.rate ?? 0).plus(rate?.cessRate ?? 0);
  return new Decimal(item.saleRate).times(percent.div(100).plus(1));
}

/** What a scanned number stands for. The whole number is looked for first, so a printed barcode always wins over a scale label. */
export async function scan(ctx: ModuleCtx, code: string): Promise<ScannedItem> {
  const usable = (item: ItemRecord): ItemRecord => {
    if (item.status !== 'active') throw new AppError('INVENTORY_BARCODE_ITEM_INACTIVE', { item: item.name });
    return item;
  };
  const [hit] = await mastersService.getItemsByBarcodes(ctx.client, ctx.companyId, [code]);
  if (hit) {
    const item = usable(hit);
    return item.barcode === code
      ? { kind: 'piece', item, unit: item.unit, unitFactor: '1', quantity: '1' }
      : { kind: 'box', item, unit: item.altUnit!, unitFactor: new Decimal(item.altUnitFactor!).toString(), quantity: '1' };
  }

  const settings = await getSettings(ctx);
  const label = readScaleLabel(code, settings);
  const weighed = label ? (await mastersService.getItemsByNumber(ctx.client, ctx.companyId, label.itemNumber))[0] : undefined;
  if (!label || !weighed || new Decimal(label.value).isZero()) throw new AppError('INVENTORY_BARCODE_NOT_FOUND', { code });
  const item = usable(weighed);
  let quantity = new Decimal(label.value);
  if (settings.valueKind === 'price') {
    const price = await priceWithTax(ctx, item);
    if (price.lte(0)) throw new AppError('INVENTORY_BARCODE_PRICE_MISSING', { item: item.name });
    quantity = Decimal.max(quantity.div(price).toDecimalPlaces(3, Decimal.ROUND_HALF_UP), '0.001');
  }
  return { kind: 'scale', item, unit: item.unit, unitFactor: '1', quantity: quantity.toString() };
}

export async function lookup(ctx: ModuleCtx, code: string): Promise<BarcodeLookup> {
  const found = await scan(ctx, code);
  return { ...found, item: presentItem(found.item, ctx.permissions) };
}

const COUNTER = 'BARCODE';
const LAST_NUMBER = 9_999_999_999;

async function nextNumber(ctx: ModuleCtx): Promise<string> {
  for (;;) {
    const row = await one<{ n: number }>(
      ctx,
      `INSERT INTO module_counters (company_id, prefix, last_value) VALUES ($1, $2, 1)
       ON CONFLICT (company_id, prefix) DO UPDATE SET last_value = module_counters.last_value + 1
       RETURNING last_value AS n`,
      [ctx.companyId, COUNTER],
    );
    const n = Number(row!.n);
    if (n > LAST_NUMBER) throw new AppError('INVENTORY_BARCODE_NUMBERS_USED_UP');
    const code = inStoreNumber(n);
    if ((await mastersService.getItemsByBarcodes(ctx.client, ctx.companyId, [code])).length === 0) return code;
  }
}

/** Gives each item without a barcode a number of the shop's own. An item that has one keeps it. */
export async function giveNumbers(ctx: ModuleCtx, body: BarcodeNumbersBody): Promise<BarcodeNumbers> {
  const items = await mastersService.getItemsByIds(ctx.client, ctx.companyId, body.itemIds);
  const out: BarcodeNumbers['items'] = [];
  for (const item of items) {
    if (item.barcode === null) await mastersService.updateItem(ctx.client, ctx.companyId, item.id, { barcode: await nextNumber(ctx) }, ctx.actor, { allowMissingHsn: true });
  }
  for (const item of await mastersService.getItemsByIds(ctx.client, ctx.companyId, body.itemIds)) out.push({ id: item.id, barcode: item.barcode! });
  return { items: out };
}
