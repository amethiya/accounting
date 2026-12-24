import { APP_SCREENS, APP_SWITCHES, opens } from '../support/every-screen.ts';
import { test, useCompany } from '../support/test.ts';

test.describe('Every screen of the app opens', () => {
  test.describe.configure({ mode: 'parallel' });
  useCompany({ features: APP_SWITCHES });
  for (const [path, name] of APP_SCREENS) {
    test(`${name} (${path})`, async ({ page }) => opens(page, path));
  }
});
