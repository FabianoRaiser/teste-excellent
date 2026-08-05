/**
 * Utilities for the new alphanumeric CNPJ format (Receita Federal, IN RFB
 * 2.229/2024). The 12-character root/order is alphanumeric; the two check
 * digits (DV) remain numeric and are computed with mod 11 using each
 * character's ASCII code minus 48 (so digits keep their value and 'A'..'Z'
 * become 17..42).
 */

const CNPJ_REGEX = /^[A-Z0-9]{12}[0-9]{2}$/;

/** Strips punctuation/whitespace and upper-cases the input. */
export function normalizeCnpj(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Checks the structural format: 12 alphanumeric chars + 2 numeric DV. */
export function hasValidCnpjFormat(cnpj: string): boolean {
  return CNPJ_REGEX.test(cnpj);
}

function calculateCheckDigit(base: string): number {
  let sum = 0;
  let weight = 2;
  for (let i = base.length - 1; i >= 0; i--) {
    const value = base.charCodeAt(i) - 48;
    sum += value * weight;
    weight = weight === 9 ? 2 : weight + 1;
  }
  const remainder = sum % 11;
  return remainder < 2 ? 0 : 11 - remainder;
}

/** Validates the two check digits (mod 11) of an already-normalized CNPJ. */
export function hasValidCnpjCheckDigits(cnpj: string): boolean {
  if (!hasValidCnpjFormat(cnpj)) return false;

  const base = cnpj.slice(0, 12);
  const providedDigits = cnpj.slice(12);

  const firstDigit = calculateCheckDigit(base);
  const secondDigit = calculateCheckDigit(base + String(firstDigit));

  return providedDigits === `${firstDigit}${secondDigit}`;
}

/** Full validation: normalizes, checks format and check digits. */
export function isValidCnpj(raw: string): boolean {
  const normalized = normalizeCnpj(raw);
  return hasValidCnpjCheckDigits(normalized);
}
