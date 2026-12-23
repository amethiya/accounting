const clean = (url: string) => url.replace(/\/+$/, '');

export const API_URL = clean(import.meta.env.VITE_API_URL || 'http://localhost:3200/api/v1');
export const WEB_APP_URL = clean(import.meta.env.VITE_WEB_APP_URL || 'http://localhost:5175');
export const SITE_URL = clean(import.meta.env.VITE_SITE_URL || 'http://localhost:5177');
