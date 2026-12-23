import { FIRM_SCREENS, opens } from '../support/every-screen.ts';
import { demoUser, openCompany, test } from '../support/test.ts';

test.describe('Every screen of an accounting firm opens', () => {
  test.use({ person: demoUser('practice-owner') });
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await openCompany(page, 'Demo CA Firm');
  });
  for (const [path, name] of FIRM_SCREENS) {
    test(`${name} (${path})`, async ({ page }) => opens(page, path));
  }
});
