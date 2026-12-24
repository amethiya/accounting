import { ADMIN_SCREENS, opens } from '../support/every-screen.ts';
import { demoUser, test } from '../support/test.ts';

test.describe('Every screen of the admin portal opens', () => {
  test.use({ portal: 'admin', person: demoUser('super-admin') });
  for (const [path, name] of ADMIN_SCREENS) {
    test(`${name} (${path})`, async ({ page }) => opens(page, path));
  }
});
