import { assertBrand } from '@books/theme/core';
import type { Brand } from '@books/theme/core';
import { create } from 'zustand';

import { brandStorage } from './storage';
import { getCurrentBrand } from '../api/endpoints';
import { apiUrl } from '../config';
import { setProductName } from '../i18n';
import { useSession } from '../session/store';
import { brandFile } from '../webShared';

const file: unknown = brandFile;
assertBrand(file, 'default.json');
/** The look the app ships with. */
export const shippedBrand: Brand = file;

interface ShownBrand {
  brand: Brand;
  /** The firm's own logo as a full address, or null when it has not uploaded one. */
  logoUrl: string | null;
}

const SHIPPED: ShownBrand = { brand: shippedBrand, logoUrl: null };

/** The firm's look kept from last time, so its people see it on the sign-in screen too. */
function remembered(): ShownBrand {
  try {
    const kept = JSON.parse(brandStorage.read() ?? 'null') as Partial<ShownBrand> | null;
    if (!kept) return SHIPPED;
    assertBrand(kept.brand, 'saved');
    setProductName(kept.brand.name);
    return { brand: kept.brand, logoUrl: typeof kept.logoUrl === 'string' ? kept.logoUrl : null };
  } catch {
    return SHIPPED;
  }
}

/** T-5601: the brand on screen. One app for everyone; the person's firm decides whose name and colours it wears. */
export const useBrand = create<ShownBrand>(() => remembered());

function show(next: ShownBrand): void {
  if (JSON.stringify(next) === JSON.stringify(useBrand.getState())) return;
  setProductName(next.brand.name);
  useBrand.setState(next);
  try {
    if (next === SHIPPED) brandStorage.clear();
    else brandStorage.write(JSON.stringify(next));
  } catch {
    // Storage is full or blocked: the look still holds until the app closes.
  }
}

/** Uploaded pictures live on the API (`/api/v1/...`). Anything else is the platform's own logo, which is the app's icon. */
const uploadedLogo = (path: string): string | null => (path.startsWith('/api/') ? new URL(path, apiUrl()).toString() : null);

/** Follows the brand of the open firm or company. Without a signal the look stays as it is. */
export async function refreshBrand(): Promise<void> {
  const { epoch, workspace } = useSession.getState();
  try {
    const { source, brand } = await getCurrentBrand();
    const now = useSession.getState();
    // Signed out, or another workspace opened, while the answer was on its way.
    if (now.epoch !== epoch || now.workspace?.id !== workspace?.id) return;
    assertBrand(brand, 'signed-in');
    show(source === 'host' ? { brand, logoUrl: uploadedLogo(brand.logo) } : SHIPPED);
  } catch {
    // Asked again the next time the app or a workspace is opened.
  }
}
