import { barcodeLookup, barcodeNumbers, barcodeSettings } from '@books/shared';
import type { BarcodeNumbersBody, BarcodeSettingsBody } from '@books/shared';

import { moduleGet, moduleSend } from './module-client.js';

const base = '/inventory/barcodes';
export const lookUpBarcode = (code: string, signal?: AbortSignal) => moduleGet(`${base}/lookup`, barcodeLookup, { code }, signal);
export const getBarcodeSettings = (signal?: AbortSignal) => moduleGet(`${base}/settings`, barcodeSettings, {}, signal);
export const saveBarcodeSettings = (body: BarcodeSettingsBody) => moduleSend('PUT', `${base}/settings`, barcodeSettings, body);
export const giveBarcodeNumbers = (body: BarcodeNumbersBody) => moduleSend('POST', `${base}/numbers`, barcodeNumbers, body);
