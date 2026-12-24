import type { FastifyRequest } from 'fastify';

import { sessionKind } from './session-tokens.js';

/** The name of an uploaded file as the person knows it. React Native percent-encodes it before sending; browsers do not. */
export function uploadName(request: FastifyRequest, filename: string): string {
  if (sessionKind(request) !== 'phone') return filename;
  try {
    return decodeURIComponent(filename);
  } catch {
    return filename;
  }
}
