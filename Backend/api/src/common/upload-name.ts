import type { FastifyRequest } from 'fastify';

import { sessionKind } from './session-tokens.js';

/** What a browser escapes in a file name it sends: the double quote and line breaks, and nothing else. */
const BROWSER_ESCAPES: Record<string, string> = { '%22': '"', '%0D': '', '%0A': '' };

/** The name of an uploaded file as the person knows it. React Native percent-encodes the whole name before sending. */
export function uploadName(request: FastifyRequest, filename: string): string {
  if (sessionKind(request) !== 'phone') return filename.replace(/%(?:22|0D|0A)/g, (found) => BROWSER_ESCAPES[found] ?? found);
  try {
    return decodeURIComponent(filename);
  } catch {
    return filename;
  }
}
