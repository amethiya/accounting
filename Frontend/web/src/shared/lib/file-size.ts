/** A file size as a `{ unit, value }` pair the caller words in the viewer's language (a count of bytes, not money). */
export function splitFileSize(bytes: number): { unit: 'b' | 'kb' | 'mb'; value: string } {
  if (bytes < 1024) return { unit: 'b', value: String(bytes) };
  if (bytes < 1024 * 1024) return { unit: 'kb', value: (bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0) };
  return { unit: 'mb', value: (bytes / (1024 * 1024)).toFixed(1) };
}
