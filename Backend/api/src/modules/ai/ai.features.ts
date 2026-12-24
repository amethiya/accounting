import type { AskedFeature, FeatureDefinition } from './ai.types.js';
import { bankLines } from './features/bank-lines.js';
import { booksCheck } from './features/books-check.js';
import { clientQuestion } from './features/client-question.js';
import { improveNote } from './features/improve-note.js';
import { billRead, photoCheck, saleWords } from './features/papers.js';
import { businessNote, reminderText } from './features/words.js';

/** What can be asked. A new one needs a row here, its answer in the shared contracts and an address in ai.routes.ts. */
export const FEATURES: Record<AskedFeature, FeatureDefinition> = {
  bill_read: billRead,
  sale_words: saleWords,
  photo_check: photoCheck,
  bank_lines: bankLines,
  books_check: booksCheck,
  client_question: clientQuestion,
  reminder_text: reminderText,
  business_note: businessNote,
  improve_note: improveNote,
};
