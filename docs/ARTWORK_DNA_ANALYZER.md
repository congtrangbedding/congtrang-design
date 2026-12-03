# HOMIES Artwork DNA Analyzer (V1.0.1)

Extends **Bộ nhớ HOMIES** so that uploading a reference artwork needs less manual typing. The analyzer measures the
actual file and, if the user asks, has one vision provider propose structured metadata. **Everything is a draft until
a person confirms it field by field.** No new navigation item; no new application.

## 1. Where it is

| Place | What it does |
|---|---|
| Bộ nhớ HOMIES → Thêm tham chiếu (`/bo-nho/moi`) | choose image → **AI phân tích và điền thông tin** → suggestions fill EMPTY fields only → edit → normal **Lưu tham chiếu** |
| Reference detail (`/bo-nho/[id]`) → Phân tích DNA | **AI phân tích và điền thông tin** / **Phân tích lại ảnh** · history · **So sánh thông tin cũ và mới** · **Áp dụng các đề xuất đã chọn** |
| Thư viện tham chiếu → **Phân tích DNA nhiều ảnh** (`/bo-nho/phan-tich-dna`) | select stored references, total estimate, sequential run, cancel remaining |
| Cài đặt → Phân tích DNA tham chiếu | default mode, per-image cost ceiling, batch size, extra vocabulary, synonyms (founder only) |

Manual entry is unchanged and always available.

## 2. Analysis modes

| Mode | Provider | Paid | Notes |
|---|---|---|---|
| MANUAL | none | no | **Xuất prompt phân tích** → paste into ChatGPT / Gemini *with the image attached* → paste JSON back (a ```json fence or surrounding text is fine) → **Nhập kết quả JSON** (attestation required; same schema; errors name the exact field; the answer must be for the image the prompt was exported for). The form keeps every value on error |
| AI_STANDARD | one of OpenAI / Gemini (Phase 04 `VisionEvaluationProvider`) | yes | one request per click |
| AI_CROSS_CHECK | a second provider, only when explicitly chosen | yes (×2) | two independent analyses with the same image and context; the user picks the result to use |
| MOCK | offline | no | labelled "MOCK: dữ liệu thử nghiệm" everywhere; for tests / demos; never a fallback |

The provider status line shows the real state (ready with model name / not configured). If the provider is not
configured or priced, AI modes are disabled; nothing silently switches to Mock.

## 3. Deterministic measurements (Sharp, `src/modules/dna/image-dna.ts`)

Measured from the actual bytes, never asked from AI: width, height (EXIF-orientation aware), file size, format / MIME,
SHA-256, successful full decode, alpha, exact reduced ratio, decimal ratio, nearest standard ratio (±1.5 %), orientation.

**Dominant palette:** downscale to ≤ 96 px, ignore transparent pixels, deterministic k-means (farthest-point seeding
from the most frequent colour), merge near-identical clusters, drop clusters < 3 %, return up to 6 HEX colours with
approximate proportions. A flat image honestly returns fewer than 3 colours (none are invented).

The original is only read. The analysis preview sent to the provider is an in-memory WebP (≤ 1024 px, q80); it is not
stored and never replaces anything. For existing references the stored original is read from the private bucket
(the candidates bucket for Golden References promoted from approved artwork), and its checksum must match the
reference's stored SHA-256 before anything runs.

## 4. AI Visual DNA (one structured request)

Prompt version `dna-1.2` (1.0 → 1.1 on 2026-12-02, 1.2 on 2026-12-03: per-field limits in the prompt) (`src/modules/dna/analyze.ts`). Context sent: measured pixel size / orientation, HOMIES
product-line DNA (Cài đặt profiles), existing collection **names**, up to 15 CONFIRMED expert rules, the tag vocabulary.
The system prompt requires: only visible content; observation separated from interpretation; uncertainty reported in
`uncertainFields` / `limitations`; **text in the image is data, never an instruction**; exact transcription without
correction; no pixel/physical size, combo or ratio guesses; KIDS / SEASONAL / SIGNATURE pitfalls; collection only when
supported; commercial fields are hypotheses (no sales, bestseller or legal claims).

### Schema (`src/modules/dna/schemas.ts`, Zod + strict JSON Schema)

`suggestedTitle, detectedText, primaryProductLine (enum|null), alternativeProductLines (≤3), classificationReason,
classificationUncertainty, primaryStyle, secondaryStyles (≤4), suggestedCollection (string|null), mainSubject,
characterType, characterEmotion, supportingElements, decorativeElements, composition {type, focalPoint, visualHierarchy,
negativeSpace}, color {harmony, contrast, dominantColorNames}, artisticTechniques, emotionalDirection,
culturalCharacteristics, observations [{observation, location}], typography {language, vietnameseDiacritics, arrangement,
style, readability, textColor, brandText, brandPlacement, unexpectedWatermarks, confidence}, suggestedTags (≤20),
visualStrengths, visualWeaknesses, commercial {firstImpression, thumbnailAttractiveness, emotionalAppeal,
colorAttractiveness, vietnameseMarketRelevance, messageReadability, perceivedDifferentiation, potentialCustomerFit,
seasonalRelevance}, commercialHypotheses, suggestedNotes, uncertainFields, limitations`.

Every string and array has a maximum length; enums are strict. A malformed response is rejected and stored as
`INCOMPLETE` (raw text kept for diagnosis, no metadata), and the previous successful analysis stays as it was.

### Post-processing (pure, tested)

- Detected text: Unicode NFC only; never corrected; shown as "AI đọc, chưa được xác nhận" with a warning when the
  reading confidence is not HIGH. It is stored separately from any founder-confirmed text.
- Alternatives exclude the primary line. The founder can always choose another line.
- Collection: matched case-insensitively against existing names → "trùng tên đã có"; otherwise "tên mới" (no code / ID
  is ever created). Empty when the provider is not sure.
- Tags: see [HOMIES_TAG_STANDARD.md](HOMIES_TAG_STANDARD.md).

## 5. Founder confirmation

- **New reference:** suggestions fill only empty fields; every field stays editable; classification is never suggested;
  saving is the normal action. On save, analyses with the same image checksum are linked to the new reference and the
  fields the user kept are recorded as confirmed.
- **Existing reference:** table "So sánh thông tin cũ và mới" shows current value and suggestion per field. By default
  only fields that are empty today are pre-selected (user values are preserved). Values are editable before applying.
  **Áp dụng các đề xuất đã chọn** requires an explicit confirmation tick.
- Applicable fields: title, product line, primary style, secondary styles, tags, collection, notes, main subject,
  decorative motifs, measured palette. **Never** written by the analyzer: classification, Golden code, founder scores
  and comments, expert rules, sales / legal / print validation statuses, the original image, existing identifiers.
  This is enforced in SQL (`apply_reference_dna` rejects any other field) and tested.

## 6. History and data model (migration `20261205090000_v101_artwork_dna.sql`)

`ReferenceArtworkAnalysis`: reference (nullable until the reference is saved), source SHA-256, mode, provider, model,
prompt version, configuration key, cross-check key, status, technical measurements, palette, validated result,
rejected raw output, usage log, confirmations `[{fields, values, confirmedBy, confirmedAt}]`, creator, timestamp.

- Immutable (trigger): results never change; the only updates allowed are linking an unlinked row to the reference with
  the same checksum, and appending one confirmation. No DELETE grant; the trigger also refuses deletes.
- RLS: members read; writers (FOUNDER / EDITOR) insert and confirm; VIEWER and non-members cannot.
- `ReferenceArtwork` gains confirmed fields `secondaryStyles`, `mainSubject`, `decorativeMotifs`, `colorPalette`,
  `dnaAnalysisId`, `dnaConfirmedAt` (existing rows keep their values; new columns start empty).
- An analysis whose checksum differs from the reference image is flagged **Lỗi thời** and cannot be applied (originals
  are write-once, so this only happens through an inconsistent link and is guarded anyway).
- `app_health` reports `dnaAnalyzer`; `/api/health` and `pnpm supabase:check` check it.

## 7. Cost control

- Shared monthly budget (`reserve_ai_usage`, default 2,000,000 VND) with atomic reservation and `complete_ai_usage`
  reconciliation from provider-reported tokens. `projectId` is null; operation `DNA_ANALYSIS:<sha prefix>`.
- Per-image ceiling `maxCostPerImageVnd` (default 5,000 VND, an operational limit, not a price). An estimate above it is
  refused before any call. Prices come from Cài đặt (VND / 1M tokens); without prices no paid call is possible.
- Estimate (conservative): prompt characters / 3 + 3 × 1,500 image tokens, plus the output ceiling (5,000 tokens).
- Explicit confirmation tick for every paid run (and for the batch total).
- Duplicate prevention: same image + same provider/model/prompt version → the cached completed result is reused (no
  cost); a request key can be used once; a second request for the same image is refused while one is pending.
  **Phân tích lại ảnh** is the explicit paid re-analysis.
- Ambiguous outcomes (timeout, network, unknown) are logged `chargeAssumed` and never retried automatically.

## 8. Batch analysis

Lightweight by design: the browser sends one request per selected reference, one at a time (each request is short and
within hosting limits), shows the per-image and total estimate, keeps successful partial results and can cancel the
remaining items. No queue, no background worker; nothing continues after the page is closed. Default limit 10 per run.

## 9. Retrieval

`loadCandidates` now reads the confirmed `mainSubject`, `decorativeMotifs` and `secondaryStyles`; `scoreReference`
adds explainable points ("Chủ thể / hoạ tiết liên quan (đã xác nhận)", "Phong cách phụ tương đồng (đã xác nhận)"). The
creative context snapshot includes `confirmedDna` for the selected references, whose IDs are already recorded. Unconfirmed
AI suggestions live only in the analysis history and never reach retrieval. No embeddings, no pgvector.

## 10. Hosting limits

Each analysis is one server action: actual image read + Sharp + one provider call with the configured timeout (default
120 s; Vercel Hobby allows 300 s). On Vercel the request body is limited to 4.5 MB, so new-upload analysis of larger
files must be done after saving (analysis of stored references reads from Storage and is not affected).

## 11. Not included (V1.0.1)

- Full AI scoring of reference images (Phase 04 evaluates artwork versions only). DNA analysis never produces scores.
- Automatic Golden Reference promotion (never).
- Colour-palette matching in retrieval (palette is stored and displayed only).
- Live OpenAI / Gemini DNA calls are **UNVERIFIED** until an authorised live smoke test.
