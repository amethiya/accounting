import { z } from 'zod';

/** Picks the messages out of what WhatsApp sends. Delivery receipts and anything unknown are skipped, never refused. */
export interface IncomingMessage {
  providerId: string;
  from: string;
  type: 'file' | 'text' | 'other';
  body: string | null;
  mediaId: string | null;
  fileName: string | null;
}

const media = z.object({ id: z.string().min(1).max(300), caption: z.string().optional(), filename: z.string().optional() });
const message = z.object({
  id: z.string().min(1).max(300),
  from: z.string().min(5).max(20),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  image: media.optional(),
  document: media.optional(),
});
const payload = z.object({
  entry: z.array(
    z.object({
      changes: z.array(z.object({ field: z.string(), value: z.object({ metadata: z.object({ phone_number_id: z.string() }).optional(), messages: z.array(z.unknown()).optional() }) })),
    }),
  ),
});

const cut = (text: string | undefined, max: number): string | null => text?.trim().slice(0, max) || null;

export function messagesIn(raw: string, phoneNumberId: string): IncomingMessage[] {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return [];
  }
  const parsed = payload.safeParse(json);
  if (!parsed.success) return [];
  const values = parsed.data.entry.flatMap((e) => e.changes).filter((c) => c.field === 'messages' && c.value.metadata?.phone_number_id === phoneNumberId);
  return values
    .flatMap((c) => c.value.messages ?? [])
    .flatMap((m): IncomingMessage[] => {
      const one = message.safeParse(m);
      if (!one.success) return [];
      const { id, from, type, text, image, document } = one.data;
      const file = type === 'image' ? image : type === 'document' ? document : undefined;
      if (file) return [{ providerId: id, from, type: 'file', body: cut(file.caption, 1000), mediaId: file.id, fileName: cut(file.filename, 200) }];
      if (type === 'text') return [{ providerId: id, from, type: 'text', body: cut(text?.body, 1000), mediaId: null, fileName: null }];
      return [{ providerId: id, from, type: 'other', body: null, mediaId: null, fileName: null }];
    });
}
