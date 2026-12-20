/**
 * Picks only the keys `react-hook-form`'s `formState.dirtyFields` marks as
 * touched out of `values`, for a PATCH body that must never resend untouched
 * fields (T-0311 WP-E1: "Edit sends only dirty fields", `update*Body`
 * schemas are `.strict()` partials). `dirtyFields` mirrors `values`'
 * shape with `true`/nested-object markers wherever RHF detected a change.
 */
export function pickDirtyFields<T extends Record<string, unknown>>(
  values: T,
  dirtyFields: Partial<Record<keyof T, unknown>>,
): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(dirtyFields) as Array<keyof T>) {
    if (dirtyFields[key]) {
      patch[key] = values[key];
    }
  }
  return patch;
}
