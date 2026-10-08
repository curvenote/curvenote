const ISSN_RE = /^(\d{4})-?(\d{3}[\dX])$/;

/** `NNNN-NNNC` with a valid check digit (ISO 3297), or null. */
export function normalizeIssn(raw: string): string | null {
  const match = ISSN_RE.exec(raw.trim().toUpperCase());
  if (!match) {
    return null;
  }
  const digits = `${match[1]}${match[2]}`;
  const sum = [...digits.slice(0, 7)].reduce((acc, d, i) => acc + Number(d) * (8 - i), 0);
  const check = (11 - (sum % 11)) % 11;
  const expected = check === 10 ? 'X' : String(check);
  return digits[7] === expected ? `${match[1]}-${match[2]}` : null;
}
