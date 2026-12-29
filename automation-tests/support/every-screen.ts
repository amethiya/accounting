import type { Page } from '@playwright/test';

import { ADMIN_FEATURES, WEB_FEATURES } from '../../packages/shared/src/feature-registry/index.ts';
import { COMPANY_FEATURES } from '../../packages/shared/src/settings/registry.ts';
import { main } from './screen.ts';
import { expect } from './test.ts';

// The app keeps its own list of screens, the one behind Ctrl K. These tests open every screen on that list, so a new
// screen is tested from the day it is added, without writing anything here.
const PROBLEMS = /don.t have access|can.t open|could not find that page|couldn.t load|could not load|something went wrong/i;

const ready = (features: typeof WEB_FEATURES) => features.filter((f) => f.status === 'available' && f.route && !f.route.includes(':'));
const company = ready(WEB_FEATURES).filter((f) => !f.route!.startsWith('/practice'));
const practice = ready(WEB_FEATURES).filter((f) => f.route!.startsWith('/practice'));
const admin = ready(ADMIN_FEATURES).filter((f) => f.route !== '/plans/mine'); // only for a partner's own bills

/** One test for each address, because two entries of the list may lead to the same screen. */
const screens = (features: typeof WEB_FEATURES) => [...new Map(features.map((f) => [f.route!.split('?')[0]!, f.text.en.title])).entries()];

export async function opens(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(main(page).getByRole('heading').first()).toBeVisible({ timeout: 15_000 });
  await expect(main(page)).not.toContainText(PROBLEMS);
  expect(new URL(page.url()).pathname.startsWith(path) || path === '/', `${path} sent the person to ${page.url()}`).toBe(true);
  // Only the page area scrolls. When the window itself can scroll, the menu and the top bar move away with it.
  const extra = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  expect(extra, `${path} lets the whole window scroll, menu included`).toBeLessThanOrEqual(0);
}

/** Everything Settings > Features can turn on: a screen of a feature that is off sends the person elsewhere. */
export const ALL_COMPANY_FEATURES = COMPANY_FEATURES.filter((f) => f.available).map((f) => f.key);

export const APP_SCREENS = screens(company);
export const FIRM_SCREENS = screens(practice);
export const ADMIN_SCREENS = screens(admin);
