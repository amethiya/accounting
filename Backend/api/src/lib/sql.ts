/**
 * Escapes `%`, `_` and the escape character itself so user text is matched
 * literally by ILIKE (Postgres' default escape character is a backslash).
 * Callers wrap the result in `%...%` themselves.
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
