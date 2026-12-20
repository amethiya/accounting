import { getReceiptContent } from '../../../shared/api/expenses.js';

/** Saves the stored file through a short-lived anchor; the object URL is revoked straight away. */
export async function saveReceiptFile(id: string, fileName: string, companyId?: string): Promise<void> {
  const { blob } = await getReceiptContent(id, true, undefined, companyId);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
