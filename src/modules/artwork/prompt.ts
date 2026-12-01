/**
 * Final image prompts. The creative requirements come unchanged from the approved Phase 02 GenerationPrompt
 * (same requirement block for every provider); only provider framing and the typography mode addendum differ.
 */
export type TypographyModeCode = "AI_TEXT" | "TEXT_LAYER";

export type PromptReference = { kind: "reference" | "collection"; label: string };

export function typographyAddendum(mode: TypographyModeCode, exactText: string): string {
  if (mode === "TEXT_LAYER") {
    return [
      "TYPOGRAPHY MODE — CONTROLLED TEXT LAYER:",
      "Do NOT draw any letters, words, numbers or the word HOMIES anywhere in the image.",
      "Ignore the EXACT TEXT and brand signature lines above: the exact Vietnamese text and the HOMIES signature are added later as separate layers.",
      "Keep a calm, uncluttered area where the text will go, as described in the typography placement.",
    ].join("\n");
  }
  return [
    "TYPOGRAPHY MODE — ARTISTIC TEXT IN THE IMAGE:",
    `The only words allowed are exactly «${exactText.normalize("NFC")}» and the small brand text HOMIES.`,
    "Spell every Vietnamese letter and diacritic exactly as given. Do not add, translate, shorten or omit words.",
  ].join("\n");
}

export function referenceAddendum(refs: PromptReference[]): string {
  if (refs.length === 0) return "";
  const lines = ["ATTACHED IMAGES (in order):"];
  refs.forEach((r, i) => {
    lines.push(
      r.kind === "reference"
        ? `${i + 1}. ${r.label} — style direction only; do not copy it.`
        : `${i + 1}. ${r.label} — selected artwork from the same collection: keep the same character identity, palette, typography style and visual language, but create a different, separate artwork with its own composition and its own text. Do not make a collage and do not reuse its text.`,
    );
  });
  return lines.join("\n");
}

const OUTPUT_RULE = "OUTPUT: exactly one single artwork (no collage, no multiple panels, no mockup, no room scene, no frame, no watermark).";

export function finalImagePrompt(base: string, opts: { typographyMode: TypographyModeCode; exactText: string; references: PromptReference[]; notes?: string | null }): string {
  return [base.trim(), typographyAddendum(opts.typographyMode, opts.exactText), referenceAddendum(opts.references), opts.notes?.trim() ? `FOUNDER NOTES: ${opts.notes.trim()}` : "", OUTPUT_RULE]
    .filter(Boolean)
    .join("\n\n");
}

/** Edit prompt: only the requested changes; never assumes unchanged details are preserved. */
export function refinementPrompt(instructions: string, opts: { typographyMode: TypographyModeCode; exactText: string; references: PromptReference[] }): string {
  return [
    "Edit the FIRST attached image. Apply ONLY these changes requested by the founder:",
    instructions.trim(),
    "Keep everything else as close to the original as possible: character, composition, palette, style and layout.",
    typographyAddendum(opts.typographyMode, opts.exactText),
    referenceAddendum(opts.references.length ? [{ kind: "reference", label: "Image to edit" }, ...opts.references] : []),
    OUTPUT_RULE,
  ]
    .filter(Boolean)
    .join("\n\n");
}
