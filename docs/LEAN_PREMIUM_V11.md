# HOMIES AI Design Studio — LEAN PREMIUM V1.1 (Phase 05.1 — Lean Premium Optimization)

Smart Score + LEAN analysis + global loading + auto step navigation, as ONE coordinated release on top of Phase 01–05,
V1.0.1 (DNA Analyzer) and Phase 05.1 (product background removal). No new paid infrastructure, no Redis, no GPU, no new
menu. Migration `20261207090000_v110_lean_smart_score.sql` (additive only).

## 1. Repository audit (2026-12-03) → what was reused

| Need | Reused | New |
|---|---|---|
| AI analysis engine | `dna/analyze.ts` (prepare → cache → estimate → ceiling → confirm → reserve → ONE call → validate → immutable row) | LEAN mode inside the same engine (no second engine) |
| Providers, timeouts, failures | `quality/providers.ts`, `openai-responses.ts`, `recordProviderFailure` (UNKNOWN_OUTCOME) | reasoning tokens + request id recorded |
| Budget / duplicates | `reserve_ai_usage` (monthly budget, unique request key, same-operation lock), per-image ceiling | batch budget (one approval per batch, enforced per item on the server) |
| Schemas | single Zod source → documented / provider JSON Schema, `schemaLimitsBlock`, `describeIssues` | `dna/lean.ts`, numeric ranges in the LEAN limits block |
| Region / product area | Phase 05.1 `geometry.ts`, `renderRegion`, `confirmAndProcess`, `RegionEditor` | local (unsaved upload) mode of the region editor |
| Palette | `extractPalette` (transparent pixels ignored, largest remainder = 100 %) | used on the confirmed upload region too |
| Founder evaluations | `ExpertEvaluation` untouched | — (Smart Score is a separate AI reference score) |
| Batch | DNA batch runner + normalize batch | statuses, real counts, retry failed only |
| Loading | button pending labels, `useActionForm` | `components/ui/loading.tsx`, `GlobalRouteProgress`, `loading.tsx` / `error.tsx` |
| Workflow | `?buoc=` steps (Creative, Studio), `GenerationRunner` | `lib/auto-advance.ts`, `use-auto-advance.ts`, `lib/advance.ts`, `workflow-prefs.tsx` |

Not present in the repository (so not reused): a separate "Smart Reference Analyzer" module and an OpenCV.js
"Artwork Extractor"; their role is covered by the Phase 05.1 normalization (pure TypeScript geometry, no AI redraw).

## 2. Implementation checklist

- [x] A. Repository audit (above).
- [x] B. Smart Score rubric `smart-1.0` (`dna/smart-score.ts`): 25/20/20/25/10 = 100, computed totals, partial results,
      coverage, ranks S/A/B/C/D only when complete, recommendations, filters and sorting helpers.
- [x] C. LEAN schema `lean-1.0` (`dna/lean.ts`) + engine mode (`analysisMode: "LEAN" | "DEEP"`), ONE request.
- [x] D. Cost control: cache key (image checksum column + provider + model + mode + prompt/schema version + rubric
      version + reasoning effort + normalization / region), reuse setting, per-image ceiling, explicit confirmation,
      batch budget, duplicate refusal, unknown billing kept PENDING, reasoning tokens / request id / pricing snapshot.
- [x] E. Global loading components, route progress, segment `loading.tsx`, studio `error.tsx`, image error fallback.
- [x] F. Auto step navigation (pure decision + hooks + server redirect) on Reference, Creative Director, Artwork Studio.
- [x] G. Reference library: score, rank, confidence, commercial status on cards; score filters; sorting; highlight.
- [x] H. Settings (inside Cài đặt): default LEAN, cross-check off, LEAN/DEEP models, reuse, batch budget, workflow prefs.
- [x] I. Error recovery: form, image, region and analysis kept on any failure; save retry without re-analysis.
- [x] J. Additive migration (local applied + types regenerated). Cloud: applied 2026-12-03 (backup `backups/cloud-2026-12-03T05-07-20/`).
- [x] K. Regression + new tests; L. production build; M. documentation.

## 3. LEAN scoring schema

```json
{
  "suggestedTitle": "≤120", "primaryProductLine": "FAMILY|KIDS|LIVING_SET|SEASONAL|GIFT|SIGNATURE|null",
  "primaryStyle": "≤60", "mainSubject": "≤150", "supportingMotifs": ["≤60"] /* ≤6 */,
  "composition": "≤200", "detectedText": "≤300", "suggestedTags": ["≤40"] /* ≤12 */,
  "smartScore": {
    "visualImpact":            { "score": "0–25 int | null", "reason": "≤120" },
    "artisticQuality":         { "score": "0–20 int | null", "reason": "≤120" },
    "creativeDifferentiation": { "score": "0–20 int | null", "reason": "≤120" },
    "commercialPotential":     { "score": "0–25 int | null", "reason": "≤120" },
    "learningValue":           { "score": "0–10 int | null", "reason": "≤120" }
  },
  "strengths": ["≤160"] /* ≤3 */, "weaknesses": ["≤160"] /* ≤3 */, "commercialHypotheses": ["≤200"] /* ≤2 */,
  "learningNotes": "≤200", "confidence": "LOW|MEDIUM|HIGH",
  "recommendedAction": "SAVE_PRIORITY|REVIEW|LEARN_SELECTIVELY|REVIEW_LEARNING_VALUE", "limitations": ["≤200"] /* ≤4 */
}
```

- There is NO total field. `computeSmartScore` validates each criterion (integer, 0..max) and computes:
  complete → `total` = sum, `coverage` = 1, rank by band; incomplete → `total` = null, `available` (sum of present),
  `availableWeight`, `coverage` = availableWeight / 100, no rank. Missing is never zero.
- Ranks: S 95–100 (Ứng viên tham chiếu xuất sắc), A 85–94 (Ưu tiên xem xét và lưu), B 75–84 (Học hỏi có chọn lọc),
  C/D below 75 (Xem lại giá trị học hỏi cụ thể). Low scores are never rejected; nothing is saved or promoted
  automatically.
- Weights are initial design assumptions, not calibrated sales-prediction weights.
- Commercial potential is an `AI_HYPOTHESIS`; commercial verification is always `UNVERIFIED` (no sales, bestseller,
  popularity, trend, legal exclusivity or manufacturing claims). No market score exists.
- The AI never sees founder scores, previous evaluations, Golden codes or classification (tested).
- Stored on `ReferenceArtworkAnalysis` (`analysisMode`, `rubricVersion`, `smartTotal`, `smartAvailable`,
  `smartCoverage`, `smartRank`, `learningValue`, `confidence`, `imageSource`, `normalizationId`, `providerRequestId`,
  `reasoningTokens`, `pricingSnapshot`) with database constraints mirroring the rules above. Rows stay immutable.

## 4. Cost optimization

- LEAN = one request (compact schema, max output 2,500 tokens vs 5,000 for DEEP), shorter context (product lines + tag
  vocabulary only), analysis image ≤ 1024 px WebP (originals untouched). DEEP is optional and never automatic; no
  automatic cross-check, retry or image generation.
- The confirmed product area (normalized output or the region confirmed on an unsaved upload) is the image sent in
  LEAN and the only area measured for colours.
- Before execution: mode, provider, model, estimate (ESTIMATED), request count, ceiling, remaining monthly budget.
- Target 500–1,000 VND / LEAN image is a budget target. **Not financially verified**: no live paid LEAN request was
  made in this phase (tests use fake providers only).

## 5. Loading coverage

| Screen | Route skeleton | In-page |
|---|---|---|
| Tổng quan | `(studio)/loading.tsx` | — |
| Bộ nhớ HOMIES (library, filters, search) | cards skeleton | route progress on filter submit, image fallback, empty state |
| Reference detail | detail skeleton | loading buttons in DNA / region / apply |
| Thêm tham chiếu | form skeleton | stepper, processing stages, loading buttons |
| Phân tích DNA nhiều ảnh | table skeleton | BatchProgress (real counts) for DNA and normalization |
| Đánh giá artwork, Quy tắc | table skeleton | existing pending labels |
| Phát triển ý tưởng (list, project) | table / detail skeleton | existing pending labels, auto advance |
| Artwork Studio (list, project) | table / detail skeleton | GenerationRunner + auto advance |
| Kho Artwork (list, detail) | cards / detail skeleton | — |
| Cài đặt | form skeleton | — |

Route progress (`GlobalRouteProgress`): starts on internal link clicks, GET form submits and back/forward; stops when the
URL commits, on page hide, on a route error, or after 20 s. Indeterminate (no invented percentage). Reduced motion:
static bar. Studio `error.tsx` keeps the sidebar and offers "Tải lại trang".

## 6. Auto advance coverage

| Workflow | Advances after | Pauses at |
|---|---|---|
| Reference (6 sections, one page) | valid image → region decision → estimate → cost confirmed / free → validated result | region decision, paid cost confirmation, the analysis run itself, review + save; after a successful save → library with the new reference highlighted (detail page when auto advance is off) |
| Creative Director | context saved → step 3; concept selected by the user → step 4; brief approved → step 5 | concept generation, concept selection, brief generation, approval, prompt preparation |
| Artwork Studio | (existing redirects 2→3→4); all attempts succeeded → step 5; manual import saved → step 5 | provider/budget confirmation, any failed / unknown attempt, selection, review, approval |

Advancing navigates only; it never executes a step. Elapsed time or HTTP 200 is never proof. Preferences: Cài đặt →
"Quy trình và hiển thị" plus the stepper toggle (browser-local). Approvals, cost confirmation and budgets never depend on
them.

## 7. Known limitations

- Live LEAN cost and quality with OpenAI / Gemini are UNVERIFIED (fake / MOCK providers in tests).
- Processing stages 2–6 run inside one server request: the UI shows them as one indeterminate stage until the result
  (validation and scoring are marked done only after the server confirmed them).
- Reference creation steps live on one page (navigation = focus / scroll); "refresh recovery" is not supported there
  (an unsaved upload cannot survive a reload; saved analyses are kept in history and linked on save).
- Library score filters / sorting are applied in application code over the listed references (≤ 500).
- Existing references are not re-analysed automatically ("Chưa chấm điểm" until the founder runs LEAN on them).
