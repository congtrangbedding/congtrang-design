/**
 * Exact Vietnamese text handling. Text is normalised to Unicode NFC (composed diacritics)
 * once at input, then treated as an opaque exact string everywhere (concepts, briefs, prompts).
 */
export function normalizeExactText(value: string): string {
  return value.normalize("NFC").replace(/\s+/g, " ").trim();
}

// Typical UTF-8 → Latin-1 corruption ("Táº¿t" instead of "Tết") and replacement characters.
// Corruption pairs a lead byte (Ã Ä Æ á) with a Latin-1/CP1252 continuation char; real
// Vietnamese (e.g. "NGÃ BA", "Ánh") never does, so it is not flagged.
const MOJIBAKE = /[ÃÄÆ][\u0080-¿‘-„†-‰]|á[»º¹¼]|�/;
const CONTROL = /[\u0000-\u001F\u007F-\u009F]/;

export type TextCheck = { ok: true; value: string } | { ok: false; error: string };

export function checkExactText(raw: string, { maxLength = 120 }: { maxLength?: number } = {}): TextCheck {
  const value = normalizeExactText(raw);
  if (CONTROL.test(raw.replace(/[\r\n\t]/g, ""))) return { ok: false, error: "Chữ chứa ký tự điều khiển không hợp lệ." };
  if (MOJIBAKE.test(value)) {
    return { ok: false, error: "Chữ có vẻ bị lỗi mã hóa (ví dụ “Táº¿t”). Hãy gõ lại bằng bộ gõ tiếng Việt Unicode." };
  }
  if (value.length > maxLength) return { ok: false, error: `Chữ quá dài (tối đa ${maxLength} ký tự).` };
  return { ok: true, value };
}

/** True when `candidate` contains the exact text (NFC-insensitive to composition only). */
export function containsExactText(candidate: string, exact: string): boolean {
  return candidate.normalize("NFC").includes(normalizeExactText(exact));
}
