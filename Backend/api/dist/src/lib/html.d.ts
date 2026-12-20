/**
 * T-1307 D6: HTML for server-rendered documents. Every interpolation is escaped unless it is a `Raw`
 * (the result of another `html` call, or `raw()` for generated CSS). User data in a name, address or note
 * can therefore never become markup.
 */
export declare class Raw {
    readonly value: string;
    constructor(value: string);
    toString(): string;
}
/** Marks text as already safe. Only for generated CSS and fragments built by `html`. */
export declare function raw(value: string): Raw;
export declare function escapeHtml(value: string): string;
export type HtmlValue = Raw | string | number | boolean | null | undefined | readonly HtmlValue[];
/** Tagged template: literal parts are trusted markup, every `${value}` is escaped (arrays are joined). */
export declare function html(strings: TemplateStringsArray, ...values: HtmlValue[]): Raw;
