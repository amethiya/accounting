import { Resolver } from 'node:dns/promises';

const resolver = new Resolver({ timeout: 3000, tries: 1 });

/** The three lookups a domain check needs. An object, so tests can answer for the internet. */
export const dnsLookup = {
  txt: async (name: string): Promise<string[]> => (await resolver.resolveTxt(name)).map((parts) => parts.join('')),
  cname: (name: string): Promise<string[]> => resolver.resolveCname(name),
  a: (name: string): Promise<string[]> => resolver.resolve4(name),
};

/** A missing record and a DNS server that does not answer both read as "not found". */
const orNone = (lookup: Promise<string[]>): Promise<string[]> => lookup.catch(() => []);
const clean = (name: string): string => name.toLowerCase().replace(/\.+$/, '');

export interface FoundRecords {
  owner: boolean;
  route: boolean;
}

/**
 * `owner`: the TXT record holds our token. `route`: the host is an alias of `target`, or already resolves only to the
 * same servers (a bare domain cannot be an alias, and some DNS hosts hide it).
 */
export async function findRecords(hostname: string, proofName: string, token: string, target: string): Promise<FoundRecords> {
  const [texts, aliases, addresses, ours] = await Promise.all([
    orNone(dnsLookup.txt(proofName)),
    orNone(dnsLookup.cname(hostname)),
    orNone(dnsLookup.a(hostname)),
    orNone(dnsLookup.a(target)),
  ]);
  return {
    owner: texts.some((text) => text.trim() === token),
    route: aliases.some((alias) => clean(alias) === clean(target)) || (addresses.length > 0 && addresses.every((ip) => ours.includes(ip))),
  };
}
