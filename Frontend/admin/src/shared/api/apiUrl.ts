const configured = import.meta.env.VITE_API_URL || 'http://localhost:3200/api/v1';
const pageHost = typeof window === 'undefined' ? '' : window.location.hostname;

/**
 * The API's base address. On a developer's machine a partner's brand is opened at `<partner>.localhost`, which a browser
 * treats as another site than `localhost` and so withholds the sign-in cookie. Both names reach this machine, so the API
 * is called on the page's own name there.
 */
export const API_URL = pageHost.endsWith('.localhost') ? configured.replace('//localhost', `//${pageHost}`) : configured;
