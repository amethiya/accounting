import { z } from 'zod';

/** Sending papers by WhatsApp: where to send them, and whether this person's number is known. */
export const portalWhatsAppView = z.object({
  /** The number to write to, in digits with country code. Null while no number is connected. */
  number: z.string().nullable(),
  /** The mobile number the signed-in person must send from. Null when they sign in with an email. */
  from: z.string().nullable(),
});
export type PortalWhatsAppView = z.infer<typeof portalWhatsAppView>;
