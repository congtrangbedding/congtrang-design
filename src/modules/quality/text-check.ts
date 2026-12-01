/**
 * Vietnamese exact-text comparison. Unicode NFC everywhere; only whitespace/line breaks may differ.
 * A match here compares STRINGS (metadata or AI recognition): it never proves what is rendered in the pixels.
 */
export const nfc = (s: string) => s.normalize("NFC");
export const normalizeText = (s: string) => nfc(s).replace(/\s+/g, " ").trim();

export function sameText(a: string, b: string): boolean {
  return normalizeText(a) === normalizeText(b);
}

/** Base letter without diacritics (đ → d), used to tell a wrong accent from a wrong letter. */
export function baseLetter(ch: string): string {
  return ch.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

export type TextDiff = {
  matches: boolean;
  expected: string;
  actual: string;
  missing: string[];
  extra: string[];
  wrongDiacritics: { expected: string; actual: string; index: number }[];
  wrongCharacters: { expected: string; actual: string; index: number }[];
};

/**
 * Character-level diff (Levenshtein alignment on NFC grapheme-ish code points, case-sensitive).
 * Substitutions whose base letters are equal are reported as diacritic errors.
 */
export function diffText(expectedRaw: string, actualRaw: string): TextDiff {
  const expected = normalizeText(expectedRaw);
  const actual = normalizeText(actualRaw);
  const a = [...expected];
  const b = [...actual];
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) dp[i]![j] = Math.min(dp[i - 1]![j]! + 1, dp[i]![j - 1]! + 1, dp[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
  const out: TextDiff = { matches: expected === actual, expected, actual, missing: [], extra: [], wrongDiacritics: [], wrongCharacters: [] };
  let i = a.length;
  let j = b.length;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && dp[i]![j] === dp[i - 1]![j - 1]) {
      i--;
      j--;
    } else if (i > 0 && j > 0 && dp[i]![j] === dp[i - 1]![j - 1]! + 1) {
      const e = a[i - 1]!;
      const g = b[j - 1]!;
      if (baseLetter(e).toLowerCase() === baseLetter(g).toLowerCase()) out.wrongDiacritics.unshift({ expected: e, actual: g, index: i - 1 });
      else out.wrongCharacters.unshift({ expected: e, actual: g, index: i - 1 });
      i--;
      j--;
    } else if (i > 0 && dp[i]![j] === dp[i - 1]![j]! + 1) {
      out.missing.unshift(a[i - 1]!);
      i--;
    } else {
      out.extra.unshift(b[j - 1]!);
      j--;
    }
  }
  return out;
}
