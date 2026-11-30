# AI Creative Director (Phase 02)

Turns a short product-development request into 3 concepts → a recommended direction →
a versioned Master Design Brief → per-artwork image prompts. No images are generated in Phase 02.

UI: **Phát triển ý tưởng** (`/y-tuong`), five steps on one project page (`?buoc=1..5`).

## Workflow

| Step | Screen | What happens | Stored as |
|---|---|---|---|
| 1 | Yêu cầu thiết kế | Founder form: product line, collection, theme, customer, exact Vietnamese texts (one per artwork), product type, size/shape/ratio (default 60 × 40 cm, 3:2), style, colours, personalisation, objectives, quality target | `DesignProject` (`HM-PRJ-NNNN`) |
| 2 | Kinh nghiệm và ảnh tham chiếu | Automatic retrieval → founder removes/adds references and confirmed rules | `DesignProject.contextReferenceIds / contextRuleIds` |
| 3 | So sánh ý tưởng | One structured AI request (4 logical roles) → 3 concepts + critique + recommendation. Compare side by side, select with reason, edit (new concept), reject all, request new | `CreativeContextSnapshot`, `CreativeRun`, `CreativeConcept` |
| 4 | Master Design Brief | Brief from the selected concept; per-artwork plans for combos; edit → new version; founder approval | `DesignBrief` (versioned), `ArtworkPlan` |
| 5 | Prompt tạo Artwork | Deterministic Prompt Factory from the approved brief: 4 targets × each artwork; copy; export MD/JSON | `GenerationPrompt` |

## Knowledge retrieval (no vectors, no embeddings)

`src/modules/creative/retrieval.ts`, pure and explainable. Each pick shows Vietnamese reasons.

- Scoring: same product line (+40), same collection (+25), tag overlap with theme/collection/name/style
  (+6 each, max 24), style overlap (+8), latest founder score average / 10, founder confidence bonus.
- **Golden:** same product line OR same collection only. A SEASONAL golden is never a universal standard.
- **Positive:** related by line, collection or tags. **Negative:** same product line only.
- **Rules:** current `CONFIRMED` rules for this line or general (no line). `PROPOSED` rules are excluded (count shown).
- Limits (configurable in Cài đặt, key `retrievalLimits`): golden 3, positive 3, negative 2, rules 10.
- Rubric: only the rubric of the project's own product line (Seasonal v0.1 exists for SEASONAL only).
- Images: only previews of selected golden/positive references whose file exists, max 4, only for providers
  that accept images. Missing originals are listed as limitations; the AI is told not to describe them.

The exact context of every generation is stored immutably in `CreativeContextSnapshot`.

## The four logical roles (one request)

Commercial Thinker · Creative Director · Art Director · Creative Critic are instructions inside **one**
structured request per step (`src/modules/creative/ai-prompts.ts`). Honesty rules in the prompt:
hypotheses are labelled, no sales/legal-exclusivity claims, no description of unattached images,
exact texts verbatim, no numeric artwork scores (concept estimates are LOW/MEDIUM/HIGH, labelled
"Ước tính ở mức ý tưởng — chưa có artwork thật").

## Validation (nothing invalid is saved)

`src/modules/creative/validate.ts` after Zod structure checks:

- Concepts: exactly 3; HEX palette; unknown reference IDs removed (warning); near-duplicate concepts
  (word-overlap ≥ 60 %) produce a warning to request new concepts.
- Brief: artworks must equal the project's artwork count, positions 1..n; combos need `collectionIdentity`;
  rule codes / reference IDs filtered to the context.
- **Exact text is never taken from AI output.** It is injected from the project into concepts, briefs,
  artwork plans (by SQL) and prompts.
- Rule proposals: sources must be real founder evaluations; "quotes" must be verbatim substrings of the
  founder comment; a proposal based on one evaluation is capped at MEDIUM confidence and limited to that
  evaluation's product line.

## Combos and collections

`COMBO_2` = 2, `COMBO_3` = 3, `CUSTOM_COLLECTION` = 2–12 artworks (DB-enforced). The brief carries one shared
collection identity plus one plan per artwork. Each plan is a separate `ArtworkPlan` row with design code
`HM-PRJ-NNNN-A01…`, its own exact text, layout, message and its own prompts. Prompts never combine artworks.

## Prompt Factory

`src/modules/creative/prompt-factory.ts`: deterministic templates (no AI call, no cost). One shared requirement block
(exact text, ratio, cm size, palette HEX, composition, typography, collection consistency, small "HOMIES"
bottom-right, flat, no mockup/watermark/logos, references by title) is embedded identically in all targets:
OpenAI Image, Gemini Image, Manual ChatGPT, Manual Gemini. Settings contain only known facts (ratio, cm, design
code); no invented provider parameters. Prompts require an **approved** brief.

## Expert rule extraction

Bộ nhớ HOMIES → Quy tắc chuyên gia → **Đề xuất quy tắc bằng AI**. Creates normal `ExpertRule` rows with status
`PROPOSED` plus `RuleProposal` metadata (title, confidence, uncertainty, reasoning, verbatim comments). Approval
uses the existing founder approval button. Confirmed rules and founder comments are never modified.

## Real vs Mock vs Manual

| Provider | Real AI? | Cost | Label in UI |
|---|---|---|---|
| Mock | No: fixed test data | 0 | "Mock — không phải AI thật" |
| Manual | Yes, run by the founder in ChatGPT/Gemini; JSON pasted back and validated | 0 in-app | "Nhập thủ công" |
| OpenAI / Gemini | Yes, via official SDKs, when configured | budgeted | provider name |

A real-provider failure is recorded (`CreativeRun` FAILED, `AiUsageLog` FAILED) and shown; it is never replaced by mock output.
