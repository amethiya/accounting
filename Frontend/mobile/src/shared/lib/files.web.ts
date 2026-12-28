/** Browser preview of `files.ts`. */
export function shareFile(bytes: Uint8Array<ArrayBuffer>, _name: string, mimeType: string): Promise<boolean> {
  window.open(URL.createObjectURL(new Blob([bytes], { type: mimeType })), '_blank');
  return Promise.resolve(true);
}

export const openFile = shareFile;
export const keepForViewing = (bytes: Uint8Array<ArrayBuffer>): Promise<string> => Promise.resolve(URL.createObjectURL(new Blob([bytes])));
export const sizeOf = (): number => 0;
export const clearFiles = (): void => undefined;

export async function papersBody(fields: Record<string, string>, files: readonly { uri: string; name: string }[]): Promise<FormData> {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  for (const f of files) body.append('file', await (await fetch(f.uri)).blob(), f.name);
  return body;
}

/** The browser preview keeps what waits only while the page is open. */
export const keepForSending = <F>(_id: string, files: readonly F[]): F[] => [...files];
export const keptAddress = (_id: string, uri: string): string => uri;
export const dropKept = (): void => undefined;
export const readKeptList = (): string | null => null;
export const writeKeptList = (): void => undefined;
