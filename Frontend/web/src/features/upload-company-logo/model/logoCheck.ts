/** The server's limits (T-0704): PNG, JPEG or WebP, at most 1 MB. Checked first so a bad file never leaves the browser. */
export const LOGO_MAX_BYTES = 1_048_576;
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export type LogoCheck = 'type' | 'size' | null;

export function checkLogoFile(file: Pick<File, 'type' | 'size'>): LogoCheck {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return 'type';
  if (file.size > LOGO_MAX_BYTES) return 'size';
  return null;
}
