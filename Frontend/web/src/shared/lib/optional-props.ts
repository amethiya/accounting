/**
 * Spreads a single prop only when `value` isn't `undefined` — for passing an
 * optional value (e.g. `errors.name?.message`, typed `string | undefined`)
 * into a `packages/ui` component whose prop is declared `error?: string`.
 * Under the workspace's `exactOptionalPropertyTypes`, `error={value}` is a
 * type error when `value`'s type includes `undefined`, even though the prop
 * itself is optional — the key must be entirely absent, not present-with-
 * undefined. `{...withDefined('error', value)}` gives exactly that.
 */
export function withDefined<K extends string, V>(
  key: K,
  value: V | undefined,
): { [P in K]: V } | Record<string, never> {
  if (value === undefined) {
    return {};
  }
  return { [key]: value } as { [P in K]: V };
}
