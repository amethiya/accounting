import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';

import { answerDay, readAnswer } from './einvoices.answer.js';

const IRN = 'a5c12dca80e743321740b001fd70953e8738d109865d28ba4013750f2046f229';
async function sheet(rows: unknown[][]): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  book.addWorksheet('Report').addRows(rows);
  return Buffer.from(await book.xlsx.writeBuffer());
}

describe('the answer file', () => {
  it('finds the columns of the Excel sheet by their titles, under a heading', async () => {
    const answer = await readAnswer(
      await sheet([['Generated e-invoices'], ['Sl. No', 'Ack No', 'Ack Date', 'Doc No', 'Doc Type', 'Inv Value.', 'Recipient GSTIN', 'Status', 'IRN', 'SignedQRCode'], [1, 112010036563310, '2026-12-05 14:03:00', 'INV/1', 'INV', 100, 'x', 'ACT', IRN.toUpperCase(), 'a.b.c'], [2, '', '', 'INV/2', 'INV', 5, 'x', 'ERR', '', '']]),
    );
    expect(answer).toEqual({ rows: [{ number: 'INV/1', docType: 'sales_invoice', irn: IRN, ackNumber: '112010036563310', ackDate: '2026-12-05', signedQr: 'a.b.c' }], incomplete: ['INV/2'] });
  });

  it('reads the JSON, wherever the number of the document sits', async () => {
    const answer = await readAnswer(Buffer.from(`[{"AckNo":112010036563310,"AckDt":"2026-12-05 14:03:00","Irn":"${IRN}","SignedQRCode":"a.b.c","DocDtls":{"Typ":"CRN","No":"CN/1","Dt":"05/12/2026"}}]`));
    expect(answer?.rows).toEqual([{ number: 'CN/1', docType: 'credit_note', irn: IRN, ackNumber: '112010036563310', ackDate: '2026-12-05', signedQr: 'a.b.c' }]);
  });

  it('gives nothing for any other file', async () => {
    expect(await readAnswer(Buffer.from('hello'))).toBeNull();
    expect(await readAnswer(Buffer.from('{"a":1}'))).toBeNull();
    expect(await readAnswer(await sheet([['Name', 'Amount'], ['x', 1]]))).toBeNull();
  });

  it('reads both ways of writing a day', () => {
    expect([answerDay('05/12/2026 02:03:00 PM'), answerDay('2026-12-05T10:00'), answerDay('soon')]).toEqual(['2026-12-05', '2026-12-05', null]);
  });
});
