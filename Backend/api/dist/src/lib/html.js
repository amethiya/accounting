/**
 * T-1307 D6: HTML for server-rendered documents. Every interpolation is escaped unless it is a `Raw`
 * (the result of another `html` call, or `raw()` for generated CSS). User data in a name, address or note
 * can therefore never become markup.
 */
export class Raw {
    value;
    constructor(value) {
        this.value = value;
    }
    toString() {
        return this.value;
    }
}
/** Marks text as already safe. Only for generated CSS and fragments built by `html`. */
export function raw(value) {
    return new Raw(value);
}
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(value) {
    return value.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}
function render(value) {
    if (value === null || value === undefined || value === false || value === true)
        return '';
    if (value instanceof Raw)
        return value.value;
    if (Array.isArray(value))
        return value.map(render).join('');
    return escapeHtml(String(value));
}
/** Tagged template: literal parts are trusted markup, every `${value}` is escaped (arrays are joined). */
export function html(strings, ...values) {
    let out = strings[0] ?? '';
    values.forEach((value, i) => {
        out += render(value) + (strings[i + 1] ?? '');
    });
    return new Raw(out);
}
//# sourceMappingURL=html.js.map