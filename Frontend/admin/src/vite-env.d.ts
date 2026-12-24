/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL: string;
  readonly VITE_DEFAULT_BRAND: string;
  /** Where the main app lives, for the link from an approved support request. Optional. */
  readonly VITE_WEB_APP_URL?: string;
  /** Dev only: the host the portal asks the API for a brand (T-2312 D1). */
  readonly VITE_BRAND_HOST?: string;
  /** `true` shows the Hindi scaffold in the language menu (T-0501 D7). */
  readonly VITE_ENABLE_LOCALE_HI?: string;
  /** `true` (dev only) adds the pseudo-locale to the language menu (T-0501 D7). */
  readonly VITE_I18N_PSEUDO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
