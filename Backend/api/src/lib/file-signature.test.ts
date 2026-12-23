import { describe, expect, it } from 'vitest';

import { sniffAttachment } from './file-signature.js';

const PDF = Buffer.from('%PDF-1.4\n');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const zip = (inside: string) => Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from(inside)]);

describe('sniffAttachment', () => {
  it.each([
    ['a PDF', PDF, 'gst.pdf', 'application/pdf', 'application/pdf'],
    ['a PDF sent without a useful type', PDF, 'gst.pdf', 'application/octet-stream', 'application/pdf'],
    ['a type with parameters', Buffer.from('a,b\n'), 'list.csv', 'text/csv; charset=utf-8', 'text/csv'],
    ['a PNG with an upper-case extension', PNG, 'SCAN.PNG', 'image/png', 'image/png'],
    ['a workbook', zip('xl/workbook.xml'), 'tb.xlsx', '', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ])('accepts %s', (_what, head, name, declared, contentType) => {
    expect(sniffAttachment(head, name, declared)?.contentType).toBe(contentType);
  });

  it.each([
    ['a program named .pdf', Buffer.from('MZ program'), 'bill.pdf', 'application/pdf'],
    ['a PDF named .png', PDF, 'bill.png', 'application/pdf'],
    ['a PDF declared as an image', PDF, 'bill.pdf', 'image/png'],
    ['a Word file named .xlsx', zip('word/document.xml'), 'letter.xlsx', ''],
    ['binary named .csv', Buffer.from([0x61, 0x00, 0x62]), 'list.csv', 'text/csv'],
    ['a web page', Buffer.from('<html></html>'), 'page.html', 'text/html'],
  ])('refuses %s', (_what, head, name, declared) => {
    expect(sniffAttachment(head, name, declared)).toBeNull();
  });
});
