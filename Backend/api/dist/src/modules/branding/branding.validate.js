import { isAllowedBrandFont, isAllowedBrandRadius, isValidBrandColor } from '@books/shared';
import { contrastViolations } from '@books/theme/contrast';
import { assertBrand } from '@books/theme/core';
import { AppError } from '../../common/errors.js';
/**
 * T-2301 D5: the one validation for a brand, used by create/update (throws) and by POST /branding/brands/validate (collects).
 * Order: assertBrand (complete token set) -> colour format -> radius -> font -> strings -> logo path -> WCAG contrast.
 */
const STRING_LOCALES = ['en', 'hi'];
const STRING_MAX = 300;
const round2 = (n) => Math.round(n * 100) / 100;
/** Structural problems (not contrast). Empty means the brand can go through the contrast check. */
export function structuralProblems(value) {
    try {
        assertBrand(value, 'request');
    }
    catch (error) {
        const detail = error instanceof Error ? error.message : 'invalid brand';
        return [{ reason: 'BRAND_INVALID', params: { detail }, message: detail }];
    }
    const brand = value;
    const problems = [];
    for (const [mode, set] of [['light', brand.colors], ['dark', brand.darkColors]]) {
        for (const [token, color] of Object.entries(set)) {
            if (!isValidBrandColor(token, color)) {
                problems.push({ reason: 'BRAND_COLOR_INVALID', params: { token, mode }, message: `Colour "${token}" (${mode}) is not valid.` });
            }
        }
    }
    if (!isAllowedBrandRadius(brand.radius))
        problems.push({ reason: 'BRAND_RADIUS_NOT_ALLOWED', message: 'Radius not allowed.' });
    if (!isAllowedBrandFont(brand.fontFamily))
        problems.push({ reason: 'BRAND_FONT_NOT_ALLOWED', message: 'Font not allowed.' });
    if (brand.strings) {
        for (const [locale, bundle] of Object.entries(brand.strings)) {
            if (!STRING_LOCALES.includes(locale)) {
                problems.push({ reason: 'BRAND_INVALID', params: { detail: `Unknown locale "${locale}" in strings.` }, message: `Unknown locale "${locale}" in strings.` });
                continue;
            }
            for (const [key, text] of Object.entries(bundle ?? {})) {
                if (typeof text === 'string' && text.length > STRING_MAX) {
                    problems.push({ reason: 'BRAND_INVALID', params: { detail: `strings.${locale}.${key} is longer than ${STRING_MAX} characters.` }, message: `strings.${locale}.${key} is too long.` });
                }
            }
        }
    }
    // The logo is a same-origin path or an https URL; never a data: or javascript: URL.
    if (!(brand.logo.startsWith('/') && !brand.logo.startsWith('//')) && !brand.logo.startsWith('https://')) {
        problems.push({ reason: 'BRAND_INVALID', params: { detail: 'logo must be a path starting with / or an https:// URL.' }, message: 'Logo path is not valid.' });
    }
    return problems;
}
export function contrastProblems(brand) {
    const out = [];
    for (const mode of ['light', 'dark']) {
        for (const v of contrastViolations(brand, mode))
            out.push({ mode, fg: v.fg, bg: v.bg, ratio: round2(v.ratio), min: v.min });
    }
    return out;
}
/** Non-throwing verdict for the editor (D5, D9 validate endpoint). */
export function validateBrandDraft(value) {
    const problems = structuralProblems(value);
    const errors = problems.map((p) => ({ reason: p.reason, message: p.message }));
    // Contrast needs parseable hex values: skip it while the set is structurally unusable.
    const violations = problems.length === 0 ? contrastProblems(value) : [];
    return { valid: errors.length === 0 && violations.length === 0, violations, errors };
}
/** Throws the first structural problem, else a contrast failure carrying every violated pair. */
export function assertValidBrand(value) {
    const problems = structuralProblems(value);
    const first = problems[0];
    if (first) {
        if (first.reason === 'BRAND_INVALID')
            throw new AppError('BRAND_INVALID', { detail: first.params?.detail ?? first.message });
        if (first.reason === 'BRAND_COLOR_INVALID')
            throw new AppError('BRAND_COLOR_INVALID', { token: first.params?.token ?? '', mode: first.params?.mode ?? '' });
        throw new AppError(first.reason);
    }
    const brand = value;
    const violations = contrastProblems(brand);
    if (violations.length > 0)
        throw new AppError('BRAND_CONTRAST_FAILED', { count: violations.length }, { details: { violations } });
    return brand;
}
//# sourceMappingURL=branding.validate.js.map