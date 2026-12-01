# AI Visual Evaluation (Phase 04)

`src/modules/quality/providers.ts` defines `VisionEvaluationProvider` (one multimodal request, strict JSON output):

| Provider | Implementation | Paid | Notes |
|---|---|---|---|
| MockVisionProvider | deterministic output from the version checksum | no | labelled "MOCK — không phải đánh giá thật"; tests/demos only |
| Manual | export package + paste JSON (`manualEvaluationPackage` / `importManualEvaluation`) | no API | founder must attest the real image was attached |
| OpenAIVisionProvider | official `openai` SDK, Responses API, `input_image` data URL, strict `json_schema` | yes | candidate `detail: high`, references `low`; `maxRetries: 0` |
| GeminiVisionProvider | official `@google/genai` SDK, `generateContent` + `inlineData`, `responseJsonSchema` | yes | blocked prompts → SAFETY; retry attempts 1 |

Models and prices are the existing Phase 02 configuration (Cài đặt → Nhà cung cấp AI). No model id is hardcoded; the
configured model must accept image input. Keys stay on the server. The request shapes reuse the Phase 02 verified
usage of both SDKs. **Live OpenAI/Gemini evaluation is IMPLEMENTED — LIVE API UNVERIFIED.**

## Request content (`prepareEvaluation`)

- The **actual candidate image** (stored WebP preview, ≤ 1600 px) — first, labelled CANDIDATE. If it cannot be read,
  the evaluation is saved as `INCOMPLETE`, no request is sent, nothing is inferred from text.
- Approved brief excerpt, artwork plan, exact text, ratio and size, brand defaults (flat, no mockup, small HOMIES).
- Up to 3 reference images (Golden / positive of the same line or collection); negative references as text.
  References without an image are listed in `knowledgeContext.missingReferenceImages`.
- Confirmed founder rules only (PROPOSED rules are excluded and counted).
- Product-line rubric (ACTIVE, else newest DRAFT labelled provisional); no rubric → no criterion scores.
- Reference founder scores are given as calibration context only. Never revealed: the founder's score of the
  candidate, other AI scores, the quality target.

## Output (`schemas.ts`)

Aesthetic 0–100, visual commercial 0–100 (separate; not a sales prediction), confidence, criterion scores with
evidence, strengths, weaknesses, visible evidence, technical issues (LOW…BLOCKING), text recognition (detected text,
missing / wrong characters, wrong diacritics, unexpected text, readability, confidence, location), brand check,
reference comparison + `tooCloseToReference`, recommendations (method enum), limitations.

Validation: Zod schema; every rubric criterion exactly once, integer within 0..max, no unknown keys; the total is
**computed** (a model-stated total is ignored); recommendation rule codes outside the provided rules are dropped. An
invalid response is stored as `INCOMPLETE` with the rejected text (the usage stays recorded).

## Modes

- **STANDARD** — one provider.
- **PREMIUM** — OpenAI then Gemini, identical context and rubric, sequential, neither sees the other; shared
  `crossCheckKey`. Comparison (`compareEvaluations`): score differences, per-criterion disagreement (gap ≥ 25 % of the
  criterion maximum), technical-issue disagreement, text-recognition disagreement. Flagged when any score gap ≥
  threshold (default 8). This is an operational review threshold, not a statistical confidence measure. Scores are
  never averaged; the founder reviews.
- **ADJUDICATION** — optional third evaluation after a flagged disagreement, with explicit cost confirmation; it sees
  summaries of both assessments and is stored with `independent = false`.

## Cost

Estimate before execution (prompt length + 3 image allowances for the high-detail candidate + 1 per reference, output
≤ 6,000 tokens). Paid calls need an explicit confirmation, then `reserve_quality_usage` (optional project ceiling +
shared monthly budget, atomic) — see AI_BUDGET_CONTROL.md. Timeouts / network errors are recorded as FAILED with
`chargeAssumed = true` and are never retried automatically.

## Live smoke test (not run)

To verify, after configuring a model with image input and token prices: run one Standard evaluation from Bước 6 on a
founder-chosen artwork with the cost confirmation ticked, then compare the stored usage with the provider dashboard.
Do this once per provider, and once in Premium mode. Not executed in Phase 04.
