import type { PracticeStatementClient } from '@books/shared';

export interface StatementGuess {
  clientId: string | null;
  bankAccountId: string | null;
}

/** Words that say what kind of business it is, not which one. */
const COMMON_WORDS = new Set(['pvt', 'private', 'ltd', 'limited', 'llp', 'and', 'the', 'co', 'company', 'ms', 'm', 's']);
const MIN_NAME_LENGTH = 4;

const words = (text: string): string[] => text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{M}]+|\p{N}+/gu) ?? [];

/** The digit runs in a file name. Card-style masks ("XXXX1234") leave the last digits as a run of their own. */
const digitRuns = (text: string): string[] => text.match(/\d+/g) ?? [];

const endsLike = (runs: string[], last4: string): boolean => last4.length === 4 && runs.some((run) => run.endsWith(last4));

/** "2026" or "0326" in a file name is far more likely a date than an account. Such an account is only used once its client is known. */
const looksLikeDate = (last4: string): boolean => /^(19|20)\d\d$/.test(last4) || /^(0[1-9]|1[0-2])\d\d$/.test(last4);

function clientByName(fileName: string, clients: PracticeStatementClient[]): PracticeStatementClient | null {
  const inFile = new Set(words(fileName));
  const joined = words(fileName).join('');
  let best: PracticeStatementClient | null = null;
  let bestLength = 0;
  let tie = false;
  for (const client of clients) {
    const own = words(client.name).filter((word) => !COMMON_WORDS.has(word));
    const name = own.join('');
    if (name.length < MIN_NAME_LENGTH) continue;
    // Whole words, or a name of several words written as one ("AshaTraders").
    if (!own.every((word) => inFile.has(word)) && !(own.length > 1 && joined.includes(name))) continue;
    if (name.length > bestLength) {
      best = client;
      bestLength = name.length;
      tie = false;
    } else if (name.length === bestLength) tie = true;
  }
  return tie ? null : best;
}

/** The account a file of this client most likely belongs to: the only one, or the one whose last digits are in the file name. */
export function accountFor(fileName: string, client: PracticeStatementClient): string | null {
  if (client.accounts.length === 1) return client.accounts[0]?.id ?? null;
  const runs = digitRuns(fileName);
  const matching = client.accounts.filter((account) => endsLike(runs, account.last4));
  return matching.length === 1 ? (matching[0]?.id ?? null) : null;
}

/**
 * Whose statement a file probably is, from its name alone (T-2622): the client's name first, then an account number ending that
 * only one client has. When two fit equally well it guesses nothing. The person always sees and can change the guess.
 */
export function guessTarget(fileName: string, clients: PracticeStatementClient[]): StatementGuess {
  const name = fileName.replace(/\.[^.]+$/, '');
  const client = clientByName(name, clients);
  if (client) return { clientId: client.id, bankAccountId: accountFor(name, client) };
  const runs = digitRuns(name);
  const hits = clients.flatMap((c) => c.accounts.filter((a) => !looksLikeDate(a.last4) && endsLike(runs, a.last4)).map((a) => ({ clientId: c.id, bankAccountId: a.id })));
  return hits.length === 1 && hits[0] ? hits[0] : { clientId: null, bankAccountId: null };
}
