import { CREATIVE_FIELDS, modeOf, type BriefSelections, type CreativeField } from "./brief-options";
import { BRAND_RULES } from "./constants";
import type { ContextPayload } from "./context";
import { briefOutputSchema, conceptsOutputSchema, ruleProposalsOutputSchema, schemaLimitsBlock, type ConceptAi } from "./schemas";

/**
 * Text sent to the AI. The four logical roles (Commercial Thinker, Creative Director,
 * Art Director, Creative Critic) are combined in ONE structured request per step.
 */
const CORE = `You are the HOMIES AI Creative Director team for a Vietnamese home-textile brand (rugs/mats).
Goal: a few exceptional, distinctive, commercially attractive artworks — not generic volume.

Work as four roles in one response:
A. COMMERCIAL THINKER — target customer, purchase motivation, Vietnamese market relevance, seasonality, first impression.
B. CREATIVE DIRECTOR — product story, theme, emotion, visual identity, differentiation, commercial message.
C. ART DIRECTOR — composition, palette (HEX), characters, focal point, artistic typography, decoration, brand signature, negative space, safe margins.
D. CREATIVE CRITIC — weaknesses: generic or repetitive ideas, weak focus, wrong Vietnamese context, clutter, poor positioning, too similar to references.

Honesty rules (mandatory):
- Use founder knowledge (evaluations, comments, confirmed rules) as evidence and cite it.
- Label market claims as hypotheses. You have NO sales data and NO market research.
- Never claim legal exclusivity, copyright clearance, or proven sales performance.
- Only describe visual details of reference images that are actually attached. If a reference has no attached image, rely on its written evaluation only and say so.
- Do not copy references; use them for direction only.
- Product-line knowledge applies to its own product line; a seasonal reference is not a universal standard.
- Exact Vietnamese texts are fixed by the founder: reproduce them verbatim (same diacritics), never translate, shorten or "improve" them.
- No numeric artwork quality scores: no artwork exists yet. Concept estimates are qualitative (LOW/MEDIUM/HIGH) and concept-level only.
- Write all content in Vietnamese (HEX codes and IDs stay as-is).

HOMIES artwork rules:
${BRAND_RULES.map((r) => `- ${r}`).join("\n")}`;

/** Exact text of one artwork for prompts: an empty text is the explicit NO_TEXT state (never the words "no text"). */
export const exactTextLabel = (t: string) => (t === "" ? "NO_TEXT (artwork has no text except the small HOMIES signature)" : `"${t}"`);

const DIRECTION_RULE: Record<string, string> = {
  INHERIT: "All 3 concepts build on approved HOMIES knowledge (CONTEXT.references / rules) while staying distinct.",
  EXPLORE: "All 3 concepts explore alternative commercial ideas beyond the current HOMIES references (hypotheses only: no market evidence is available).",
  BREAKTHROUGH: "All 3 concepts are substantially different visual directions within the brand rules.",
  BALANCED: "Concept 1 = A. inherit HOMIES knowledge; concept 2 = B. explore market alternatives (hypotheses only); concept 3 = C. breakthrough direction.",
  AI: "Choose the best mix of A. inherit HOMIES / B. explore alternatives / C. breakthrough and state which approach each concept uses.",
};

/**
 * Structured brief (V1.2 / V1.2.1): AUTO fields are proposed INSIDE this concept request (no separate AI call) and
 * their previous values are never sent as requirements; NONE fields are explicitly not used.
 */
function selectionsBlock(ctx: ContextPayload): string {
  const s = ctx.project.briefSelections as BriefSelections | undefined;
  if (!s) return "";
  const NAMES: Record<CreativeField, string> = { objective: "business objective", customers: "target customer", style: "visual style", palette: "colour palette", characters: "characters / main subject", motifs: "decorative motifs", text: "text wording", emotional: "emotional direction", positioning: "positioning" };
  const delegated = CREATIVE_FIELDS.filter((f) => f !== "text" && modeOf(s, f) === "AUTO").map((f) => NAMES[f]);
  const none = CREATIVE_FIELDS.filter((f) => modeOf(s, f) === "NONE").map((f) => NAMES[f]);
  const autoText = (s.artworks ?? []).map((a, i) => (a.textMode === "AUTO" ? `#${i + 1} (${a.textLanguage})` : null)).filter(Boolean);
  const sizes = (s.artworks ?? []).map((a, i) => `#${i + 1} ${a.widthCm}×${a.heightCm} cm ${a.shape} ${a.aspectRatio}${a.textLanguage === "NO_TEXT" ? " NO_TEXT" : ` (${a.textLanguage})`}`);
  return [
    "\nSTRUCTURED BRIEF (CONTEXT.project.briefSelections, chosen by the user from options):",
    delegated.length ? `- The user asked YOU to propose: ${delegated.join(", ")}. Fill them concretely in every concept; ignore any earlier value of these fields.` : "- Respect every selected option; do not replace the user's choices.",
    none.length ? `- Do NOT use: ${none.join(", ")}.` : "",
    autoText.length ? `- Propose 2–3 short message options for artwork ${autoText.join(", ")} in typographyDirection; the founder will confirm the exact wording later.` : "",
    `- Creative approach: ${DIRECTION_RULE[s.creativeDirection ?? "AI"] ?? DIRECTION_RULE.AI} Never produce concepts that differ only in colours.`,
    sizes.length > 1 ? `- Per-artwork format: ${sizes.join("; ")}.` : "",
    "- Do not claim verified trends or demand: there is no market or sales evidence in this phase.",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Compact JSON (no indentation): same content, roughly a quarter fewer input characters/tokens. */
function contextBlock(ctx: ContextPayload): string {
  return `CONTEXT (JSON):\n${JSON.stringify(ctx)}`;
}

export function conceptsPrompt(ctx: ContextPayload): { system: string; user: string } {
  return {
    system: CORE,
    user: `${contextBlock(ctx)}

TASK: Develop exactly 3 genuinely different creative concepts for this project.
- They must differ in story, main subject, composition and palette — not variations of one idea.
- Every concept must work with the exact texts: ${ctx.project.exactTexts.map(exactTextLabel).join(", ")}.
- ${ctx.project.artworkCount > 1 ? `This is a ${ctx.project.artworkCount}-artwork collection: each concept must describe a shared collection identity that allows one artwork per exact text.` : "This is a single artwork."}
- Artwork: ${ctx.project.widthCm} × ${ctx.project.heightCm} cm, ratio ${ctx.project.aspectRatio}, shape ${ctx.project.shape}.
- relevantReferenceIds may only contain ids from CONTEXT.references.
- Then critique each concept (critique[i] refers to concepts[i]) and recommend one.
- Be concise: 1–3 sentences per text field, no repetition of the CONTEXT. Do not write a Master Design Brief or prompts in this step.${selectionsBlock(ctx)}

${schemaLimitsBlock(conceptsOutputSchema)}`,
  };
}

export function briefPrompt(ctx: ContextPayload, concept: ConceptAi): { system: string; user: string } {
  const n = ctx.project.artworkCount;
  return {
    system: CORE,
    user: `${contextBlock(ctx)}

SELECTED CONCEPT (approved direction from the founder):
${JSON.stringify(concept)}

TASK: Write the Master Design Brief for production.
- artworks must contain exactly ${n} item(s), positions 1..${n}. Artwork i carries exact text ${ctx.project.exactTexts.map((t, i) => `#${i + 1} ${exactTextLabel(t)}`).join(", ")} (inserted by the system; do not alter it).
- ${n > 1 ? "Fill collectionIdentity: shared visual language, palette, character, typography and decorative consistency, with a unique message and variation for each artwork." : "collectionIdentity must be null (single artwork)."}
- founderRulesApplied may only list ruleCode values from CONTEXT.rules. referenceIds only ids from CONTEXT.references.
- negativeRequirements must include: no mockup, no watermark, no extra logos or slogans, no text other than the exact text and small "HOMIES".
- qualityChecklist: concrete, checkable items for the finished artwork (exact text and diacritics, HOMIES bottom-right, ratio, flat artwork, palette, focal point).

${schemaLimitsBlock(briefOutputSchema)}`,
  };
}

export type EvaluationForRules = {
  id: string;
  code: string | null;
  referenceTitle: string;
  productLineCode: string;
  aestheticScore: number | null;
  commercialScore: number | null;
  confidence: string | null;
  comment: string | null;
  positiveSignals: string[];
  negativeSignals: string[];
};

export function ruleExtractionPrompt(evaluations: EvaluationForRules[], existingRules: { ruleCode: string; statement: string; status: string }[]) {
  return {
    system: `You analyse founder evaluations for HOMIES (Vietnamese rug brand) and PROPOSE candidate commercial design rules.
- Proposals are hypotheses for the founder to approve; they are never automatically confirmed.
- Do not overgeneralise: a rule supported by a single artwork must have LOW or MEDIUM confidence and apply only to that artwork's product line.
- supportingComments must be verbatim quotes from the founder comments provided (do not paraphrase inside quotes).
- sourceEvaluationIds may only contain ids from the input.
- Do not restate rules that already exist (listed below).
- Never claim sales performance or legal exclusivity as fact.
- Write in Vietnamese.`,
    user: `EVALUATIONS (JSON):\n${JSON.stringify(evaluations, null, 2)}\n\nEXISTING RULES:\n${JSON.stringify(existingRules, null, 2)}\n\nTASK: Propose up to 5 rules.\n\n${schemaLimitsBlock(ruleProposalsOutputSchema)}`,
  };
}
