import { tailwindPreset } from '@books/theme';
import type { Config } from 'tailwindcss';


/**
 * The Admin Portal's Tailwind config. It contributes nothing but `content` and
 * `presets` — every colour, radius and font resolves through the shared preset,
 * which in turn resolves through CSS variables set by the active brand
 * (HANDOFF §7.2). Never add a colour here.
 */
export default {
  presets: [tailwindPreset],
  content: ['./index.html', './src/**/*.{ts,tsx}', '../../packages/ui/src/**/*.{ts,tsx}'],
} satisfies Config;
