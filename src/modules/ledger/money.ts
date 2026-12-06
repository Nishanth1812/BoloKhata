export const MAX_AMOUNT_PAISE = 100_000_000;

export function assertValidAmountPaise(n: number): void {
  if (!Number.isSafeInteger(n) || n <= 0 || n > MAX_AMOUNT_PAISE) throw new RangeError('Invalid amount in paise');
}

export function formatRupees(paise: number): string {
  if (!Number.isSafeInteger(paise)) throw new RangeError('Invalid amount in paise');
  const absolute = Math.abs(paise);
  const rupees = Math.floor(absolute / 100).toLocaleString('en-IN');
  const fraction = absolute % 100;
  return `${paise < 0 ? '-' : ''}₹${rupees}${fraction ? `.${String(fraction).padStart(2, '0')}` : ''}`;
}
