# CLAUDE.md — HOMIES AI Design Studio V1.0 (Lean Premium)

Guidance for Claude Code (and any engineer) working in this repository.

## What this is

A lean internal tool that helps HOMIES (Vietnamese home-textile ecommerce brand)
develop a **small number of exceptional Master Artworks** (10–20 / month) for rugs
and related products. It is not a mass-generation tool. The founder's expert
judgement is the core asset; the app captures it, retrieves it, and keeps a human
in control of every approval.

Read before working: `docs/PROJECT_SCOPE.md`, `docs/ARCHITECTURE.md`,
`docs/PHASE_STATUS.md`.

## Non-negotiable rules

1. **One phase at a time.** Never start the next phase automatically. Check
   `docs/PHASE_STATUS.md` for the current phase and stop at its boundary.
2. **Never fabricate.** No invented AI scores, business metrics, reference images,
   prices or sales figures. Empty states are fine; fake data is not.
3. **Never overwrite** an original AI evaluation with a founder evaluation. Both are
   stored independently.
4. **Never overwrite artwork.** Every generation/refinement creates a new version.
   Approved versions are immutable. Originals are preserved byte-for-byte.
5. **Human final approval.** Nothing enters the Master Artwork Library without
   explicit human approval AND passing technical QC. A high AI score never bypasses QC.
6. **Inferred expert rules stay `PROPOSED`** until the founder confirms them.
7. **Cost control on the server.** Budget and per-project image-operation limits
   (default 12) are enforced server-side before any paid call. No unbounded loops.
8. **No paid API calls** without configured credentials, budget limits, and an
   explicit user action. Automated tests use mock providers only.
9. **No hardcoded provider prices.** Pricing is configuration.
10. **Never claim print-ready** without the configured supplier validation.
11. **Secrets** live in `.env.local` only (never committed). `.env.example` documents keys.
    The web app uses ONLY `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
    `SUPABASE_SECRET_KEY` is read only by CLI scripts in `scripts/`, never by `src/`. Never print key values.
12. **Keep it simple.** Not allowed in V1.0: Redis, BullMQ, pgvector, vector search,
    fine-tuning, microservices, GPU infra, custom model training, MinIO, local-only
    infrastructure in production, enterprise admin modules. Ask before adding any new
    top-level module or navigation item.
13. **Security lives in the database.** Every table has RLS; only `AppMember` users can
    read/write. Data access goes through the signed-in user's Supabase client (never a
    service-role client in the app). Multi-step writes are SQL functions (SECURITY INVOKER).
    Any new table needs RLS + policies in a new migration, plus a test in `tests/integration/security.test.ts`.

## Stack

Next.js 16 (App Router) · TypeScript strict · Tailwind CSS 4 · shadcn/ui-style components ·
**Supabase** (PostgreSQL 17, Auth, Storage, RLS) via `@supabase/supabase-js` + `@supabase/ssr` ·
versioned SQL migrations in `supabase/migrations/` · Zod · Sharp · Vitest · Playwright · pnpm · Git.
Prisma was retired (see `legacy/README.md` and docs/ARCHITECTURE.md §1.1).

## UI

Vietnamese interface, desktop-first, responsive. Exactly seven nav items:
Tổng quan · Bộ nhớ HOMIES · Phát triển ý tưởng · Artwork Studio · Kho Artwork · Smart Template · Cài đặt.
"Smart Template" (7th item) was approved by the founder for Phase 06 on 2026-12-04; its six sub-pages
(Sản xuất bộ ảnh, Bộ sưu tập, Thư viện chất liệu, Học phong cách, Master Template, Kho ảnh thương mại) are internal
tabs, never extra sidebar items. See `docs/UI_STANDARD.md`.

## Per-phase workflow (Definition of Done)

1. Inspect the repository; preserve working code.
2. Implement only the scoped requirements of the current phase.
3. `pnpm lint` → `pnpm typecheck` → `pnpm test` (+ `pnpm test:e2e` where relevant) → `pnpm build`.
4. Document limitations in `docs/PHASE_STATUS.md`.
5. Create a Git checkpoint commit after verification.
6. Stop and report.

## Commands

```
pnpm install
pnpm dev                  # http://127.0.0.1:3000 against the Supabase project in .env.local
pnpm supabase:check       # verifies connection, migrations, RLS, private buckets (never prints keys)
pnpm supabase:add-member <email>   # grant access (needs SUPABASE_SECRET_KEY)
pnpm supabase:set-password <email> # owner types a new password in a hidden prompt (needs SUPABASE_SECRET_KEY)
pnpm lint
pnpm typecheck
pnpm build

# Local Supabase stack (Docker) for development and tests. Never touches hosted data.
pnpm supabase:start       # start + write .env.supabase-local
pnpm supabase:reset       # re-apply all migrations locally (wipes local data)
pnpm supabase:types       # regenerate src/lib/supabase/database.types.ts after a migration
pnpm test                 # Vitest unit + integration against the LOCAL stack
pnpm test:e2e             # Playwright: builds + runs the app against the LOCAL stack on :3100
pnpm dev:local            # app against the LOCAL stack

pnpm legacy:migrate [--apply]      # copy pre-Supabase local data (dry run by default)

# Cloud (SUPPER-APP, ref pxgtkyzdrmbgqwpcxhox). Supabase CLI 3.x targets LOCAL unless --remote is given.
pnpm exec supabase migration list --remote
pnpm exec supabase db push --remote --dry-run      # then without --dry-run, after a backup
pnpm build && pnpm supabase:smoke-cloud --confirm-cloud   # non-destructive cloud smoke test
pnpm backup:cloud                                    # read-only backup to backups/ (outside Supabase)
pnpm restore:verify-local --from backups/<dir> --confirm-wipe-local   # restore drill on the LOCAL stack only
```

## Cloud rules (Phase 02.1)

- `.env.local` = SUPPER-APP cloud (real founder data). `.env.supabase-local` = local stack (tests). The UI shows
  **SUPABASE CLOUD** / **LOCAL DEVELOPMENT**; `/api/health` returns `environment`.
- Never run `pnpm test`, `pnpm test:e2e`, `supabase db reset --remote`, `supabase config push` or seed imports against
  the cloud. Back up (`supabase db dump --remote`, see docs/SUPABASE_DEPLOYMENT.md §7) before any cloud migration.
- Cloud writes for verification only via `scripts/smoke-cloud.ts` (temporary users, rolled-back transaction, cleanup
  verified). Phase 02 history rows are immutable: never commit test rows to the cloud.
- Hosted SQL through the CLI needs `--read-only` for inspection; `--yes` only with the user's explicit approval.

New schema change = new file in `supabase/migrations/` (never edit an applied migration),
then `pnpm supabase:reset && pnpm supabase:types`, then tests.

## Code map (Phase 01)

- `supabase/migrations/`: 0 schema (identical to the original Prisma SQL) → 1 security
  (RLS, AppMember, triggers, write functions) → 2 storage (private buckets, policies, health) → 3 seed.
- `src/lib/supabase/`: `env.ts` (public config), `server.ts` (cookie-bound user client),
  `types.ts`, generated `database.types.ts`. `src/proxy.ts` refreshes sessions and redirects
  signed-out users. `src/lib/auth.ts` `requireMember()` is called by every page and server action.
- `src/modules/knowledge/*`: services take a `HomiesClient` (user-scoped) and plain inputs.
  Zod validates first; SQL functions enforce again. `toDomainError` maps DB errors to Vietnamese.
- `src/lib/storage/`: `StorageAdapter`; `SupabaseStorage` (private buckets, upsert:false, signed URLs);
  `LocalPrivateStorage` (legacy reader only). `src/lib/image-previews.ts`: Sharp WebP previews.
- `src/app/(studio)/`: all member pages (layout calls `requireMember`). `src/app/dang-nhap`: login.
  `src/app/api/health`: public health check (booleans/counts only).
- `scripts/`: admin CLI (check, add-member, legacy migration). Only place that may use the secret key.
- UI components in `src/components/ui` follow shadcn/ui conventions, written by hand.

## Code map (Phase 02: AI Creative Director)

- `src/modules/creative/`: `retrieval.ts` (pure, explainable scoring), `context.ts` (selection → snapshot payload,
  images only when the provider supports them), `ai-prompts.ts` (one structured request with 4 logical roles),
  `schemas.ts` (Zod + strict provider JSON Schema), `validate.ts` (post-validation; exact text never taken from AI),
  `engine.ts` (estimate → confirm → `reserve_ai_usage` → call → `complete_ai_usage` → validate → save),
  `prompt-factory.ts` (deterministic per-artwork prompts), `providers/` (Mock, OpenAI, Gemini; Manual = export/import).
- Engine functions accept `EngineDeps.providerFactory` so tests inject fake providers. **Tests never call paid APIs.**
- UI: `src/app/(studio)/y-tuong` (5 steps via `?buoc=`), rule extraction at `/bo-nho/quy-tac/de-xuat`,
  provider/budget config in Cài đặt. See docs/AI_CREATIVE_DIRECTOR.md and docs/AI_PROVIDER_CONFIGURATION.md.
- Never: silently fall back to Mock on provider failure, hardcode model IDs or prices, save unvalidated AI output,
  auto-confirm AI-proposed rules, or combine several artworks in one image prompt.

## Code map (Phase 03: Premium Artwork Engine)

- `src/modules/artwork/`: `providers/` (`types.ts` ImageProvider + structured errors, `capabilities.ts` model profiles from
  official docs 2026-12-01, `mock.ts`, `openai.ts` Images API, `gemini.ts` generateContent, `registry.ts`), `aspect.ts`
  (size/ratio planning, never stretch), `image.ts` (validation limits, previews, technical checks, crop/pad), `typography.ts`
  (bundled OFL fonts, cmap coverage check, text layer, HOMIES signature), `prompt.ts`, `cost.ts`, `image-settings.ts`,
  `storage.ts` (keys, quota, local recovery copies), `engine.ts` (confirm → estimate → job → bounded steps → recover/retry/
  reconcile/refine), `versions.ts` (manual import/revision, derivatives, decisions, workspace).
- UI: `src/app/(studio)/studio` (list = step 1; `[id]?buoc=2..5&tp=<plan>`), `src/components/artwork/*`, Cài đặt → Tạo ảnh / Lưu trữ.
- Migrations `20261202090000_phase03_artwork_engine.sql` + `…090100_phase03_seed.sql`. Bucket `homies-candidates`.
- Rules: never resend a non-PENDING attempt; no SDK auto-retries; unknown outcomes need reconciliation; a paid image is saved
  locally before anything else can fail; derivatives/edits are new versions; nothing in Phase 03 is "approved".
- Live paid test: `pnpm smoke:image …` (manual only). Tests inject fake providers via `EngineDeps.providerFactory`.

## Code map (Phase 04: Quality Control & Approval)

- `src/modules/quality/`: `technical-qc.ts` (deterministic checks on real bytes, text-layer / signature metadata),
  `text-check.ts` (NFC compare + Vietnamese diacritic diff), `rubric.ts` (versioned rubrics, criterion validation),
  `providers.ts` (VisionEvaluationProvider: Mock, OpenAI, Gemini; Manual = export/import), `schemas.ts`, `evaluate.ts`
  (actual image + knowledge context → reservation → one call → validation → immutable row; cross-check, adjudication),
  `analysis.ts` (pure: disagreement, recommendations, review state, alignment), `review.ts` (founder evaluation, human
  checks, pairwise, gate/approve/revoke, collection, golden promotion, workspace), `loop.ts` (bounded loop, off by
  default), `rules.ts` (rules from artwork evaluations, always PROPOSED), `metrics.ts`, `settings.ts`.
- UI: Artwork Studio Bước 6 `studio/[id]/step-quality.tsx` + `studio/quality-actions.ts`; Bộ nhớ HOMIES → Đánh giá
  artwork `bo-nho/danh-gia-artwork`; Cài đặt → Kiểm duyệt `cai-dat/quality-settings.tsx`; dashboard quality metrics.
- Migrations `20261203090000_phase04_quality_control.sql` + `…090100_phase04_seed.sql`.
- Rules: `approval_gate()` (SQL) is the single source of truth and the approval trigger enforces it; approval is founder
  only, version-specific, never deleted (revoke with reason); QC/evaluations never transfer between versions; NOT_CHECKED
  is never PASS; exact text always needs a human confirmation; AI scores never overwritten; no automatic approval or
  promotion; tests inject `visionFactory` / `providerFactory` (no paid calls). Test accounts include
  `editor@homies.test` (EDITOR role).

## Code map (Phase 05: Master Artwork Library & Release)

- `src/modules/library/`: `library.ts` (load/filter library, detail, collections, founder ops, packages with checksum
  verification, release metrics), `manifest.ts` (handover manifest schema 1.0 + README), `zip.ts` (STORE zip, no dep),
  `print-spec.ts` (supplier specs, spec check, downscale-only production derivative), `settings.ts` (ZIP limit).
- UI: `src/app/(studio)/kho` (library, `[code]` detail + `tai-xuong` route, `bo/[code]` collection, `goi` package
  route), Cài đặt `operations.tsx` (status, print specs, roles), dashboard release metrics.
- Migration `20261204090000_phase05_library_release.sql`. Roles: FOUNDER / EDITOR / VIEWER (`is_app_writer`).
- Rules: library rows come only from approvals (trigger); codes never change; exports founder-only and recorded;
  incomplete collections never exported; no upscaling / CMYK / mockups; backups via `pnpm backup:cloud`, restore drill
  only on the local stack (`pnpm restore:verify-local`). Test accounts include `viewer@homies.test`.

## Code map (V1.0.1: Artwork DNA Analyzer)

- `src/modules/dna/`: `image-dna.ts` (Sharp measurements + deterministic palette), `tags.ts` (vocabulary, normalization,
  suggestion rules; client-safe), `schemas.ts` (DNA Zod + strict JSON Schema, applicable fields), `analyze.ts` (prepare →
  cache → estimate → ceiling → confirm → reserve → one call → validate → immutable row; manual export/import; apply),
  `settings.ts` (`dnaSettings`), `view.ts` (serializable views, provider status).
- UI: `bo-nho/moi/create-form.tsx`, `bo-nho/[id]/dna-section.tsx`, `bo-nho/phan-tich-dna`, `bo-nho/dna-actions.ts`,
  `components/dna/*`, Cài đặt `dna-settings.tsx`. Migration `20261205090000_v101_artwork_dna.sql`.
- Rules: AI output is a draft; only `apply_reference_dna` writes DNA fields (never classification, Golden code, scores,
  statuses, originals); analyses are immutable (link + append confirmation only); synonyms only on AI suggestions; tests
  inject `visionFactory` (no paid calls).

## Hotfix rules (OpenAI timeout, 2026-12-01)

- Every OpenAI text/vision call goes through `src/modules/creative/providers/openai-responses.ts` (maxRetries 0,
  `reasoning.effort` from settings, never "none", incomplete = error). Failures are recorded with
  `src/modules/creative/usage.ts#recordProviderFailure` (ambiguous → PENDING `UNKNOWN_OUTCOME`, reconciled by a founder).
- AI pages export `maxDuration = 300`; provider timeout ≤ 240 s (`providerTimeoutMs`).

## Code map (V1.3 Core Rules V3.0)

- `src/modules/rules/core-rules.ts` (5 rules, `homiesStandard` = HM-R05 from QC + human checks), `dna/smart-score.ts`
  (`smart-3.0`, 4 criteria; `SMART_RUBRIC_HISTORY`), `dna/lean.ts` (`lean-3.0`), table `CoreRuleVersion`.
- Production / print features: `PRODUCTION_FEATURES_RETIRED` in `library/print-spec.ts` (UI hidden, data kept).
- Rules: one AI request for DNA + score; no AI for rule checks; never compare scores of different rubric versions;
  HM-R05 never applied to external references; no production management in this app.

## Code map (V1.2 Smart Design Experience)

- `src/modules/normalize/shape-detect.ts` (local detection, pure), `normalize.ts` (profile, QC, manual variant,
  `detectReferenceShape`), `components/normalize/normalize-workbench.tsx`, `region-editor.tsx` (circle / pan / undo).
- `src/modules/creative/brief-options.ts` (client-safe catalog helpers + `briefSelectionsSchema` + mapping),
  `catalog.ts` (catalog CRUD, discovery, memory suggestions), `auto-brief.ts` (optional AI Auto Brief via `execute`),
  `components/creative/smart-brief-form.tsx`, `y-tuong/brief-actions.ts`, `bo-nho/danh-muc`.
- Rules: detection only proposes; never infer shape from the photo frame; no automatic ratio tags; catalog options
  are archived not deleted; project snapshots copy names; NO_TEXT is an explicit empty exact text; no fictional trends.
- Phase 05.3 Unified Creative Mode: `smart-brief-form.tsx` has no mode buttons; creative fields default to AUTO inside
  "Sáng tạo thông minh" (collapsible categories + locks); the manual form lives at `/y-tuong/moi?bieu-mau=thu-cong`.
- V1.2.2 hotfix: reference detail = 5 client tabs (`components/reference-tabs.tsx`, `lib/reference-tabs.ts`; panels stay
  mounted). Region editor: set `vector-effect` on each SVG shape (not inherited), edit only a LOADED image, four-corner
  ratio must be confirmed by the user. Product colours only from the confirmed region (`dna/palette.ts#appliedPaletteOrigin`).

## Code map (Phase 06: Smart Template V1.3 FINAL — commercial image sets)

Scope extension approved by the founder 2026-12-04: commercial image sets are produced in this app (Commercial First,
Manual AI First). Master Artwork is OPTIONAL; Combo Image Factory handover and Phases 01–05 are unchanged.
Plan / status: `docs/smart-template/V1.3_UPGRADE_PLAN.md`, `V1.3_FEATURE_MATRIX.md`, `IMPLEMENTATION_STATUS.md`.
- ST-A (foundation): migration `20261212090000_v140_smart_template_foundation.sql` — `CommercialProject`,
  `ProductDesign`, `SourceAsset` (nullable `masterArtworkId`), `MaterialProfile` (BALI / CUU / SILICON identity rows only),
  `MaterialProfileEvent`, `MaterialImage`, `MaterialClaim`; private bucket `homies-commercial`.
- `src/modules/commercial/`: `constants.ts` (client-safe vocabulary + Zod), `grouping.ts` (pure: designs vs images,
  representative, M08 entries), `projects.ts`, `materials.ts`. UI: `src/app/(studio)/smart-template/*`,
  `src/components/commercial/*`.
- Rules: images and designs are separate rows (6 photos may be 3 designs); never create fake Artwork / reference rows;
  a linked Master Artwork re-uses its approved file (no copy); source files immutable, replace = new row + superseded
  history, nothing deleted (archive); unknown material specs stay NULL; approvals of material profile / images /
  claims are founder-only (DB triggers); a material never falls back to another material's content; no AI call in ST-A.
- ST-A.1 (UX): project page = two columns (65 % sources / 35 % product info), image-source mode at the top
  (`setInputMode`, user action only), grouping method A (`createDesignPerImage`) / B, asset library re-use
  (`addFromLibrary`: same stored file, no copy), several sizes per project (`CommercialProject.sizes`, migration
  `20261213090000_v141_project_sizes.sql`; suggestions only from APPROVED material profiles; round = diameter;
  `widthCm` / `heightCm` mirror the first size for compatibility). Material Library JSON import
  (`material-import.ts` pure parse / plan, `materials.ts#applyMaterialImport`): always DRAFT, plan recomputed on the
  server, absent fields kept, sizes / names / images untouched; headlines stored with `MaterialClaim.section`
  (TAGLINE / SURFACE / EDGE / BACKING / FEATURES / CLEANING; migration `20261214090000_v142_material_claim_section.sql`).
- ST-A.2 (Material Library V2.0): `MaterialContentSection` = canonical commercial content, 3 materials × F01–F08 (24 rows);
  `contentApproval` (wording) and `technicalVerification` are independent, founder-only, and any wording change resets
  both (DB guard); `MaterialSpecification` stores only supplied values (null = unknown = no row; VERIFIED never
  overwritten by imports); `MaterialContentEvent` = history. `material-sections.ts` (pure: group defs, 9 + 6 template
  mapping, `sectionStatus` — ready = content ∧ image ∧ technical; exports must use it). Import adapters V1.0 / V2.0 in
  `material-import.ts` (modes FILL_MISSING default / UPDATE_SELECTED / REPLACE_MATERIAL). Migration `20261215090000_v143_material_content_sections.sql`.

- ST-A.3 (Commercial Image Packs, layer C): `image-packs.ts` (pure: themes, slots, filename detection, bulk plan,
  automatic QC, slot / pack status, resolver), `image-pack-service.ts`, `components/commercial/image-packs-panel.tsx`,
  `material-tabs.tsx` (+ `lib/material-tabs.ts`), `project-image-packs.tsx`. Migration `20261216090000_v144_commercial_image_packs.sql`.
  Rules: packs independent from real photos (layer B) and wording (layer A, referenced by slot code); approved versions
  immutable (edit = new version); image approval = founder after complete manual QC; approving images / packs never
  verifies functions; publishable = approved pack ∧ 8 groups technically verified; resolver never crosses materials;
  Pattern Sync only recorded; no AI call.

- ST-B (Smart Theme Sync): `theme-dna.ts` (pure: strict `theme-dna-1.0` schema, 7 presets → pack concepts, `mergePalettes`,
  `themeReadability`, `themeWarnings`, `buildThemePrompt`), `theme-sync.ts` (versions insert-only, confirm, local palette,
  Manual AI JSON validation), `image-packs.ts#packCandidates` / `packCompatibility`, `components/commercial/theme-sync-panel.tsx`
  (step 03 of the project page). Migration `20261217090000_v145_smart_theme_sync.sql` (`ThemeDnaVersion`, project pointer,
  `CommercialProjectImagePack.usage` PRODUCTION / PREVIEW). Rules: theme never touches product pixels or artwork; no
  specification in a theme (strict schema + number-unit refusal); versions immutable; drafts = preview only, never
  publishable or suggested; no AI provider call.

## Code map (V1.4 Artwork Transfer Edition — PT-01 Template Editor)

- Plan: `docs/smart-template/V1.4_ARTWORK_TRANSFER_PLAN.md` (PT-01 … PT-04; one phase at a time, PT-02 only after PT-01 acceptance).
- `src/modules/commercial/pack-template.ts` (pure: `pack-template-1.0` schema with normalised coordinates, perspective quad
  that may lie outside the frame, surface FROM_QUAD / POLYGON, locks, shading; `artworkWindow` never stretches;
  `templateReadiness`), `artwork-transfer.ts` (pure engine: homography inverse mapping, supersampled coverage, flat-region
  lighting / grain layer; pixels outside the mask byte-identical, refused otherwise), `pack-template-service.ts`
  (server), `components/commercial/template-editor.tsx`, pages `smart-template/master-template` + `[imageId]`.
  Migration `20261218090000_v146_pack_templates.sql` (`CommercialPackTemplate`, insert-only, render check after a stored test render).
- Rules: never modify the pack image; never AI-redraw text / characters; never stretch an artwork; template versions
  immutable; a replaced source never inherits a template silently; drafts may be used for test renders only; no AI call.
- PT-01.2 Smart Auto Surface Detection: `surface-detect.ts` (pure: rim scans, RANSAC + refinement, EDGE side, kept
  corners for sides outside the photo, radius, confidence, `templateFromDetection`, `compareSurfaces`),
  `pack-template-service.ts#detectTemplateSurface`, optional `detection` metadata in the template (NEEDS_REVIEW needs
  `reviewed`). Rules: never guess corners outside the photo; never infer the physical ratio; never auto-save; manual
  geometry change drops the detection label; tests use `tests/helpers/synthetic-mat.ts`.
- PT-01.2 refinement: `surface-detect.ts` traces each rounded corner (`outline` → `surfaceMode: POLYGON`, `quad` kept for
  the mapping); `auto-fit.ts` (pure: `edgeReport`, `autoFitPlan` EXACT / EXTEND / NONE, `physicalRatioCheck` against
  VERIFIED sizes, `sizesMatchingArtwork`), placement `fit: "EXTEND"` (edge pixels repeated) + `extendAccepted`.
  Rules: never crop automatically; EXTEND only after the analysis (server re-checks) and a person's acceptance before
  storing; never change the template ratio; production staff get no ratio / crop / mask control.
- PT-01.2 Smart Partial Surface: `surface-detect.ts#reconstructMissingSide` / `narrowByCorners` (one side outside the
  photo: pinhole camera, unknown focal length, confirmed ratio, horizon above the floor product, traced corner arcs must
  be circles); statuses DETECTED / PARTIAL / NEEDS_REVIEW / FAILED; `reconstruction.alternatives` for a one-time admin
  choice. Rules: `quad` = full geometry (may be outside the photo), `polygon` = visible measured mask; never propose an
  outside corner unless unique on the visible part (≤ 2 %) or a kept configuration agrees; tests use
  `tests/helpers/synthetic-mat.ts#cameraQuad` (physically consistent perspective).

## Code map (V1.3.5 Smart Artwork Extractor V2.0)

- `src/modules/normalize/ellipse.ts` (pure: conics, rotated-ellipse fits, affine / concentric-ring perspective plans),
  `qc.ts` (pure QC v2: PASS / NEEDS_REVIEW / INSUFFICIENT_EVIDENCE / INVALID, `QC_THRESHOLDS`), `geometry.ts`
  (`ELLIPSE_RECTIFY`, `warpMatrix`, `renderEllipse`), `normalize.ts#confirmAndProcess` (render + QC before any write).
- UI: `components/normalize/region-editor.tsx` (sections A–D, fit / zoom, live preview, overlay, advanced),
  `components/reference-tabs.tsx` (`advance` navigates with ?tab=). Migration `20261211090000_v135_round_extractor.sql`.
- Rules: never a homography from one ellipse or a bounding box; inconsistent rings fall back to affine with a warning;
  INVALID never saved; non-PASS saved only with user acceptance; preview and save run the same code; overlays never
  written into outputs; no AI for geometry or colour.

## Code map (V1.1 Lean Premium: Smart Score, loading, auto advance)

- `src/modules/dna/smart-score.ts` (pure rubric + computed totals + filters), `dna/lean.ts` (LEAN schema/prompt),
  `analyze.ts` `analysisMode: "LEAN" | "DEEP"` (one engine), `knowledge/scores.ts` (library scores), `workflow/settings.ts`.
- UI: `components/ui/loading.tsx`, `components/global-route-progress.tsx`, `components/workflow-prefs.tsx`,
  `components/use-auto-advance.ts`, `lib/auto-advance.ts` (pure decision), `lib/advance.ts` (server redirect),
  `components/dna/smart-score-card.tsx`, segment `loading.tsx` / `(studio)/error.tsx`. Migration `20261207090000_v110_lean_smart_score.sql`.
- Rules: the AI never provides the total; missing ≠ zero; rank only when complete; commercial = AI_HYPOTHESIS / UNVERIFIED;
  no market score; DEEP never automatic; advancing never executes a step; approvals/costs never depend on UI preferences.

## Code map (Phase 05.1: reference normalization)

- `src/modules/normalize/`: `geometry.ts` (pure, client-safe: regions, homography, masks), `normalize.ts` (confirm region,
  render from the original, store PNG + previews, palette, display pointer), `detect.ts` (AI region suggestion).
- UI: `components/normalize/*` (region editor, views, history, batch), `bo-nho/normalize-actions.ts`, detail page
  section, batch section on `bo-nho/phan-tich-dna`. Migration `20261206090000_phase051_reference_normalization.sql`.
- Rules: never generative; originals never touched; regions/outputs immutable; AI coordinates are suggestions only;
  output is a reference, never a Master Artwork; no cm inferred from pixels.

## Code map (Phase 02.1: cloud activation)

- `src/lib/supabase/env.ts`: `supabaseTarget(url)` / `environmentLabel()`; `src/components/environment-badge.tsx`.
- `scripts/smoke-cloud.ts`: cloud smoke test (refuses local URLs or a CLI linked to another project).
- `backups/` (git-ignored): cloud dumps; contains founder data.

## Test safety

Tests and E2E read `.env.supabase-local` and refuse any non-localhost Supabase URL. They wipe and
re-seed the LOCAL stack. Test accounts: `founder@homies.test` (member), `outsider@homies.test` (not a member).

## Domain vocabulary

- Product lines: `FAMILY`, `KIDS`, `LIVING_SET`, `SEASONAL`, `GIFT`, `SIGNATURE`.
- Materials: `BALI` (felt / nỉ), `CUU` (plush / lông), `SILICON` (rubber / cao su).
- Generation modes: `MANUAL`, `SINGLE`, `PREMIUM`.
- Reference classification: `GOLDEN_REFERENCE`, `POSITIVE_REFERENCE`, `NEGATIVE_REFERENCE`, `GENERAL_REFERENCE`.
- Expert rule status: `PROPOSED` → `CONFIRMED` → `ARCHIVED` (any edit creates a new version and returns to `PROPOSED`).
- Evaluator type: `FOUNDER`, `AI_HISTORICAL` (Phase 01 never generates AI evaluations).
- Confidence: `LOW`, `MEDIUM`, `HIGH`, `VERY_HIGH`. "Aesthetic score" = the brief's "creative score".
- Cost status: `ESTIMATED` | `ACTUAL`.
- Validation status values: `PENDING` | `PASSED` | `FAILED`.
