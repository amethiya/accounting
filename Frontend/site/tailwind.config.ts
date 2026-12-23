import { tailwindPreset } from '@books/theme';
import type { Config } from 'tailwindcss';

/** The public site's Tailwind config: the shared preset (colours, radii, font) plus the larger type and spacing a marketing page needs. Never add a colour here. */
export default {
  presets: [tailwindPreset],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontSize: {
        lead: ['19px', { lineHeight: '30px' }],
        body: ['17px', { lineHeight: '28px' }],
        h3: ['22px', { lineHeight: '30px', letterSpacing: '-0.012em' }],
        h2: ['clamp(28px, 3.4vw, 42px)', { lineHeight: '1.14', letterSpacing: '-0.024em' }],
        h1: ['clamp(38px, 5vw, 64px)', { lineHeight: '1.04', letterSpacing: '-0.034em' }],
      },
      spacing: { 20: '80px', 24: '96px', 28: '112px' },
      maxWidth: { page: '1200px', prose: '62ch' },
    },
  },
} satisfies Config;
