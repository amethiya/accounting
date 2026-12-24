/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_DEFAULT_BRAND: string;
  /** The admin portal's address, linked after someone joins a partner firm (M44). */
  readonly VITE_ADMIN_URL?: string;
  /** Dev only: the host the portal asks the API for a brand (T-2311 D2). */
  readonly VITE_BRAND_HOST?: string;
  /** `true` shows the Hindi scaffold in the language menu (T-0501 D7). */
  readonly VITE_ENABLE_LOCALE_HI?: string;
  /** `true` (dev only) adds the pseudo-locale to the language menu (T-0501 D7). */
  readonly VITE_I18N_PSEUDO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
