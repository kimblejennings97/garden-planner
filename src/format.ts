/** 150 -> 12′ 6″ ; 24 -> 2′ ; 7 -> 7″ */
export function fmtLen(inches: number): string {
  const neg = inches < 0;
  let ft = Math.floor(Math.abs(inches) / 12);
  let inch = Math.round(Math.abs(inches) - ft * 12);
  if (inch === 12) { ft += 1; inch = 0; }
  const s = ft && inch ? `${ft}′ ${inch}″` : ft ? `${ft}′` : `${inch}″`;
  return neg ? "−" + s : s;
}

export const fmtSqFt = (sqIn: number) => `${(sqIn / 144).toFixed(sqIn / 144 < 10 ? 1 : 0)} sq ft`;

/**
 * Parses lengths like `12' 4"`, `12ft 4in`, `12.5'`, `150"`, `12′6″`.
 * A bare number is read as inches.
 */
export function parseLen(s: string): number | null {
  const t = s.trim().toLowerCase().replace(/[′’]/g, "'").replace(/[″”]/g, '"');
  if (!t) return null;
  const m = t.match(/^(-?\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?)?$/);
  if (m) return parseFloat(m[1]) * 12 + (m[2] ? parseFloat(m[2]) : 0);
  const n = t.match(/^(-?\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?$/);
  if (n) return parseFloat(n[1]);
  return null;
}
