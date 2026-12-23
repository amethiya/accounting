// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { render } from './entry-server.js';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('pricing page', () => {
  it.each([
    ['/pricing', ['Silver ₹1,000 per month', 'Gold ₹2,500 per month', 'Diamond ₹5,000 per month'], 'GST is added to this price'],
    ['/hi/pricing', ['सिल्वर ₹1,000 हर महीने', 'गोल्ड ₹2,500 हर महीने', 'डायमंड ₹5,000 हर महीने'], 'GST इस कीमत में अलग से जुड़ेगा'],
  ])('%s shows each plan with its price, period and tax', async (path, plans, tax) => {
    const body = text((await render(path)).body);
    for (const plan of plans) expect(body).toContain(plan);
    expect(body.split(tax)).toHaveLength(4);
  });
});
