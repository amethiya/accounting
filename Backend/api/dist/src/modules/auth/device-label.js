/**
 * A short, human-readable label derived from a User-Agent header, e.g.
 * "Chrome on macOS" (db/schema/identity.ts: `user_sessions.device_label`).
 * Deliberately a small heuristic rather than a new dependency — good enough
 * for a session list, not a full UA parser.
 */
export function deriveDeviceLabel(userAgent) {
    if (!userAgent)
        return null;
    const browser = detectBrowser(userAgent);
    const os = detectOs(userAgent);
    if (browser && os)
        return `${browser} on ${os}`;
    if (browser)
        return browser;
    if (os)
        return os;
    return 'Unknown device';
}
function detectBrowser(ua) {
    if (/edg\//i.test(ua))
        return 'Edge';
    if (/opr\/|opera/i.test(ua))
        return 'Opera';
    if (/chrome\//i.test(ua) && !/chromium/i.test(ua))
        return 'Chrome';
    if (/crios\//i.test(ua))
        return 'Chrome';
    if (/firefox\//i.test(ua))
        return 'Firefox';
    if (/version\/.*safari/i.test(ua))
        return 'Safari';
    return null;
}
function detectOs(ua) {
    if (/windows/i.test(ua))
        return 'Windows';
    if (/mac os x|macintosh/i.test(ua))
        return 'macOS';
    if (/android/i.test(ua))
        return 'Android';
    if (/iphone|ipad|ios/i.test(ua))
        return 'iOS';
    if (/linux/i.test(ua))
        return 'Linux';
    return null;
}
//# sourceMappingURL=device-label.js.map