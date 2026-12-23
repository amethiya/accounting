/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** Where "Log in" goes: the user portal's address. */
  readonly VITE_WEB_APP_URL?: string;
  /** The site's own public address, for canonical links and the sitemap. */
  readonly VITE_SITE_URL?: string;
}

declare module '@brands/*.json' {
  const value: unknown;
  export default value;
}
