// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { render } from './entry-server.js';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('pricing page', () => {
  it.each([
    ['/pricing', ['Silver ₹2,000 per month', 'Gold ₹5,000 per month'], 'GST is added to this price'],
    ['/hi/pricing', ['सिल्वर ₹2,000 हर महीने', 'गोल्ड ₹5,000 हर महीने'], 'GST इस कीमत में अलग से जुड़ेगा'],
  ])('%s shows each plan with its price, period and tax', async (path, plans, tax) => {
    const body = text((await render(path)).body);
    for (const plan of plans) expect(body).toContain(plan);
    expect(body.split(tax)).toHaveLength(plans.length + 1);
  });

  it('lists what each plan includes, and marks what is not built yet', async () => {
    const [, silver = '', gold = ''] = text((await render('/pricing')).body).split(/Silver ₹|Gold ₹/);
    expect(silver).toContain('Reading bank statements');
    expect(silver).not.toContain('Budgets');
    expect(gold).toContain('Everything in Silver');
    expect(gold).toContain('Budgets');
    expect(gold.match(/coming soon/g)).toHaveLength(1);
    expect(gold).toContain('Your own staff roles (coming soon)');
  });
});
