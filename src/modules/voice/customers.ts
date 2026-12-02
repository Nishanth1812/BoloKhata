import type { CustomerRecord } from './ports';

export type CustomerMatch =
  | { type: 'found'; customer: CustomerRecord }
  | { type: 'ambiguous'; candidates: { customerId: string; alias: string }[] }
  | { type: 'unknown' };

function normalize(value: string): string {
  return value.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLocaleLowerCase('en-IN');
}

/**
 * Deterministic resolution. A name matches customers by name or alias; an alias step
 * (after an ambiguity) matches only the alias of the candidate set. Never guesses.
 */
export function matchCustomers(customers: readonly CustomerRecord[], name: string, alias?: string,
  candidateIds?: readonly string[]): CustomerMatch {
  const pool = candidateIds ? customers.filter(c => candidateIds.includes(c.id)) : customers;
  const wanted = normalize(alias ?? name);
  const hits = alias !== undefined
    ? pool.filter(c => c.alias !== null && normalize(c.alias) === wanted)
    : pool.filter(c => normalize(c.name) === wanted || (c.alias !== null && normalize(c.alias) === wanted));
  if (hits.length === 1) return { type: 'found', customer: hits[0] };
  if (hits.length === 0) return { type: 'unknown' };
  return { type: 'ambiguous', candidates: hits.map(c => ({ customerId: c.id, alias: c.alias ?? c.name })) };
}
