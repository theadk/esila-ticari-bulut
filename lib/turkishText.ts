/**
 * Deterministic Turkish Unicode case-folding and normalization utilities.
 *
 * Solves JavaScript's well-known Turkish casing pitfalls:
 * - `'İ'.toLowerCase()` produces `'i\u0307'` (with a combining dot above U+0307)
 * - `'I'.toLowerCase()` produces `'i'` instead of `'ı'`
 * - NFD decomposed characters (`I\u0307`, `S\u0327`, `C\u0327`, `G\u0306`, `O\u0308`, `U\u0308`)
 *   from macOS/Excel/IME inputs leave combining marks behind after `toLocaleLowerCase('tr-TR')`
 * - Browsers/OSes without full `tr-TR` ICU tables fall back to default English casing.
 */

export function toTurkishLower(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .normalize('NFC')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .replace(/Ğ/g, 'ğ')
    .replace(/Ü/g, 'ü')
    .replace(/Ş/g, 'ş')
    .replace(/Ö/g, 'ö')
    .replace(/Ç/g, 'ç')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '');
}

export function normalizeTurkishSearchText(str?: string | null): string {
  return toTurkishLower(str)
    .replace(/[.,!?;:"'`()[\]{}\-_/\\*+&×°]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function foldTurkishToAscii(str?: string | null): string {
  return normalizeTurkishSearchText(str)
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactTurkishAlnum(str?: string | null): string {
  return foldTurkishToAscii(str).replace(/[^a-z0-9]/g, '');
}

export function turkishIncludes(haystack?: string | null, needle?: string | null): boolean {
  const n = foldTurkishToAscii(needle);
  if (!n) return true;
  const h = foldTurkishToAscii(haystack);
  if (!h) return false;
  if (h.includes(n)) return true;
  const hc = compactTurkishAlnum(h);
  const nc = compactTurkishAlnum(n);
  return nc.length > 0 && hc.includes(nc);
}
