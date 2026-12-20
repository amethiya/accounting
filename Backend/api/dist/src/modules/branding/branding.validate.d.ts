import { type BrandContrastViolation } from '@books/shared';
import { type Brand } from '@books/theme/core';
export interface BrandProblem {
    /** The ErrorReason the update endpoint would answer with. */
    reason: 'BRAND_INVALID' | 'BRAND_COLOR_INVALID' | 'BRAND_FONT_NOT_ALLOWED' | 'BRAND_RADIUS_NOT_ALLOWED';
    params?: Record<string, string>;
    message: string;
}
/** Structural problems (not contrast). Empty means the brand can go through the contrast check. */
export declare function structuralProblems(value: unknown): BrandProblem[];
export declare function contrastProblems(brand: Brand): BrandContrastViolation[];
/** Non-throwing verdict for the editor (D5, D9 validate endpoint). */
export declare function validateBrandDraft(value: unknown): {
    valid: boolean;
    violations: BrandContrastViolation[];
    errors: {
        reason: string;
        message: string;
    }[];
};
/** Throws the first structural problem, else a contrast failure carrying every violated pair. */
export declare function assertValidBrand(value: unknown): Brand;
