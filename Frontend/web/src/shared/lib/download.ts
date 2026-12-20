/**
 * Saves a blob to disk through a temporary object URL (T-0411 WP-E). The URL
 * is revoked shortly after the click (Safari and Firefox can cancel the download if it goes at once), so nothing is left allocated.
 */

/** Pulls the filename out of a `Content-Disposition` header, or `null` when absent or unusable. */
export function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = /filename="?([^";]+)"?/i.exec(header);
  const name = match?.[1]?.trim();
  // The server only emits [A-Za-z0-9_-] plus the extension; anything with a path separator is rejected.
  return name && !/[\\/]/.test(name) ? name : null;
}

export function saveBlob(blob: Blob, contentDisposition: string | null, fallbackName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filenameFromDisposition(contentDisposition) ?? fallbackName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
