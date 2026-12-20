import { tailwindPreset } from '@books/theme';
import type { Config } from 'tailwindcss';


/**
 * The User Portal's Tailwind config. It contributes nothing but `content` and
 * `presets` — every colour, radius and font resolves through the shared preset,
 * which in turn resolves through CSS variables set by the active brand
 * (HANDOFF §7.2). Never add a colour here.
 */
export default {
  presets: [tailwindPreset],
  // '../packages/ui' resolves to `Frontend/packages/ui`, which does not exist —
  // packages/ui actually lives at the repo root, two levels up from Frontend/web
  // (T-0311 AC7). Any class used only inside packages/ui was silently missing from
  // the built CSS until this was fixed.
  content: ['./index.html', './src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
} satisfies Config;
