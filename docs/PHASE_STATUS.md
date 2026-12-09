# Phase Status

| Phase | Name | Status | Checkpoint |
|---|---|---|---|
| 00 | Documentation & architecture | ✅ Complete (2026-11-30) | `1cbfba8` |
| 01 | Foundation & HOMIES Knowledge | ✅ Complete (local Prisma build) | `86dab14` |
| 01b | Supabase architecture update | ✅ Verified on a local Supabase stack. ⏳ SUPPER-APP: connected, migrations NOT applied | `ecd7b2f` |
| 02 | AI Creative Director | ✅ Implemented + verified locally (Mock + Manual). ⏳ Live OpenAI/Gemini pending | `dfd0bea` |
| 02.1 | Supabase Cloud activation | ✅ SUPPER-APP verified: 6/6 migrations, data, RLS, storage, cloud smoke 39/39. Founder account ✅, public sign-up OFF ✅ (2026-12-01) | see `git log` ("chore: activate supabase cloud infrastructure") |
| 03 | Premium Artwork Engine | ✅ Implemented + verified locally (Mock + Manual, fake paid providers). Migration applied to SUPPER-APP 2026-12-01 (check + cloud smoke 39/39). ⏳ Live OpenAI/Gemini UNVERIFIED | see `git log` ("feat: complete phase 03 …") |
| 04 | Quality Control & Approval | ✅ Implemented + verified locally (Mock + Manual, simulated paid providers). Migration applied to SUPPER-APP 2026-12-01 (check + cloud smoke 39/39). ⏳ Live OpenAI/Gemini vision UNVERIFIED | see `git log` ("feat: complete phase 04 …") |
| 05 | Master Artwork Library & Release | ✅ DEVELOPMENT_COMPLETE + migration applied to SUPPER-APP 2026-12-01 (check + smoke 39/39). ⏳ UAT on production; live AI unverified | `v1.0.0-rc.1` (see `git log`: "feat: complete phase 05 …") |
| 1.0.1 | HOMIES Artwork DNA Analyzer | ✅ Implemented + verified locally (Mock + Manual, fake paid providers). Migration applied to SUPPER-APP 2026-12-01 (check + smoke 39/39); code pushed with the OpenAI hotfix. ⏳ live OpenAI/Gemini UNVERIFIED | `v1.0.1-rc.1` (see `git log`: "feat: add homies artwork dna analyzer") |
| 05.1 | Product background removal (reference normalization) | ✅ Implemented + verified locally (synthetic fixtures, Mock / simulated AI). ✅ Migration applied to SUPPER-APP 2026-12-03 (check PASS, smoke 39/39); real-photo quality and live AI region suggestions UNVERIFIED | see `git log` ("feat: phase 05.1 …") |
| 05.1 (V1.1) | Lean Premium optimization: Smart Score, LEAN analysis, global loading, auto step navigation | ✅ Implemented + verified locally (fake / MOCK providers). ✅ Migration `20261207090000` applied to SUPPER-APP 2026-12-03 (check PASS, smoke 39/39); live LEAN cost UNVERIFIED | see `git log` ("feat: v1.1 lean premium …") |
| 05.2 (V1.2) | Smart Design Experience: image normalization fixes, Smart Shape Detection, Smart Creative Brief | ✅ Implemented + verified locally (synthetic fixtures, mock / fake providers). ✅ Migration `20261208090000` applied to SUPPER-APP 2026-12-03; real-photo detection accuracy and live AI Auto Brief UNVERIFIED | see `git log` ("feat: v1.2 smart design …") |
| 05.3 (V1.3) | Ecommerce Lean Core Rules V3.0: 5 rules, Smart Score V3.0 (4 criteria), production scope retired from the UI | ✅ Implemented + verified locally. ✅ Migration `20261209090000` applied to SUPPER-APP 2026-12-03 (check PASS, smoke 39/39) | see `git log` ("feat: v1.3 core rules …") |
| 05.2 refinement (V1.2.1) | Smart Creative Brief: contextual options, per-field AI control, theme-first memory, sticky action bar | ✅ Implemented + verified locally. ✅ Migration `20261210090000` applied to SUPPER-APP 2026-12-03 (backup `cloud-2026-12-03T09-16-16`, check PASS, smoke 39/39, 255 catalog options) | see `git log` ("feat: v1.2.1 …") |
| 05.2 hotfix (V1.2.2) | Reference image editor & detail UX: editor overlay fix, confirmed product ratio, product-only colours, 5 tabs, changed-only DNA comparison | ✅ Implemented + verified locally (synthetic 1122×1402 portrait photo). No migration. ✅ Pushed with V1.2.1 2026-12-03; ⏳ real-photo check on production pending | see `git log` ("fix: phase 05.2 hotfix …") |
| 05.3 (V1.3.5) | Smart Artwork Extractor V2.0: round / oval correction (rotated ellipse, crop / affine / concentric-ring perspective), two-group QC, Lean normalization UX, one confirmation | ✅ Implemented + verified locally (synthetic ground-truth fixtures). ✅ Migration `20261211090000` applied to SUPPER-APP 2026-12-04 (backup `cloud-2026-12-04T04-06-16`, check PASS, smoke 39/39); ⏳ real founder photos not tested | see `git log` ("feat: v1.3.5 smart artwork extractor …") |
| 05.3 Final Lean UX | Unified Creative Mode for Bước 1 (one interface, "Sáng tạo thông minh", AUTO by default) | ✅ Implemented + verified locally. No migration. ✅ Pushed `9c37b96` 2026-12-04 (Vercel deployment completed) | see `git log` ("feat: phase 05.3 unified creative mode …") |
| V1.4 (PT-01) | Artwork Transfer Edition — Template Editor MVP (perspective + mask + lighting / texture layer on existing pack images; pilot Silicon F01 / F06) | ✅ Implemented + verified. Migration `20261218090000` applied to SUPPER-APP 2026-12-09 (founder approval); pushed. ⏳ Founder visual acceptance | see `git log` ("feat: v1.4 pt-01 …") |
| 06 (ST-B) | Smart Theme Sync: Theme DNA versions, presets, local palette, Manual AI JSON, resolver by concept / shape, draft packs for preview | ✅ Implemented + verified. Migration `20261217090000` applied to SUPPER-APP 2026-12-09 (founder approval); pushed | see `git log` ("feat: phase 06 smart template st-b …") |
| 06 (ST-A.3) | Commercial Image Packs V1.0 | ✅ Implemented + verified. Migration `20261216090000` applied to SUPPER-APP 2026-12-08 (founder approval); pushed | see `git log` ("feat: phase 06 smart template st-a.3 …") |
| 06 (ST-A.2 FINAL) | HOMIES Material Library V2.0: 24 content groups (3 × F01–F08), content approval ≠ technical verification, V1.0 / V2.0 import with 3 modes, specifications | ✅ Implemented + verified locally. ✅ Migrations `20261213090000`, `20261214090000`, `20261215090000` applied to SUPPER-APP 2026-12-04 (backup `cloud-2026-12-04T11-10-16` incl. homies-commercial, check PASS, smoke 39/39, existing data unchanged); code pushed after the migrations | see `git log` ("feat: phase 06 smart template st-a.2 …") |
| 06 (ST-A.1) | Smart Template Lean Premium UX refinement: two columns, mode at the top, grouping A / B, asset library re-use, several sizes per product | ✅ Implemented + verified locally (+ Material Library JSON import). ✅ Migrations applied to SUPPER-APP 2026-12-04 together with ST-A.2; pushed | see `git log` ("feat: phase 06 smart template st-a.1 …") |
| 06 (ST-A) | Smart Template V1.3 FINAL — foundation & data model: commercial projects without Master Artwork, designs vs images, material library foundation | ✅ Implemented + verified locally. ✅ Migration `20261212090000` applied to SUPPER-APP 2026-12-04 (backup `cloud-2026-12-04T08-47-09`, check PASS, smoke 39/39, existing row counts unchanged); code pushed after the migration. ST-B…ST-G not started | see `git log` ("feat: phase 06 smart template st-a …") |

## V1.4 Artwork Transfer Edition — PT-01 Template Editor MVP (2026-12-09)

- Direction change: one artwork + existing Master Template images = new commercial set (only the rug print changes).
  Plan: `docs/smart-template/V1.4_ARTWORK_TRANSFER_PLAN.md`. ST-B kept as optional; ST-C / ST-D / ST-F postponed; ST-E
  backlog → PT-04. PT-02…PT-04 not started. Migrations `20261217090000` + `20261218090000` applied to SUPPER-APP 2026-12-09 after backup, dry run, check, data comparison and smoke test (39/39).

## Phase 06 — ST-B Smart Theme Sync (2026-12-09)

- Step 03 of a commercial project: immutable Theme DNA versions (7 presets, local colour measurement, Manual AI JSON with
  strict validation, editing, readability check), confirmed pointer, resolver by concept + shape, draft packs usable
  for preview only. No AI provider call. Migration `20261217090000` applied to SUPPER-APP 2026-12-09. ST-A.3
  founder check recorded; ST-E backlog (Smart QC, bulk QC / approval, logo, ZIP…) added. Details: IMPLEMENTATION_STATUS.md.

## Phase 06 — ST-A.3 Commercial Image Packs V1.0 (2026-12-08)

- Layer C of the Material Library: packs per material and concept, 8 fixed slots F01–F08 (linked to the V2.0 groups),
  smart bulk upload, automatic + manual QC, image / own-wording / pack approvals, immutable approved versions, duplicate,
  default, archive, resolver + project confirmation (Direct Reuse; Smart Pattern Sync recorded only). Material page now
  has 4 tabs. Migration `20261216090000` applied to SUPPER-APP 2026-12-08 after backup, dry run, check and smoke test (39/39). Details: IMPLEMENTATION_STATUS.md.

## HOTFIX ST-A.2 — Material Library import preview (2026-12-08)

- Production data was correct (24 / 24 groups imported and content-approved 2026-12-08 04:02 UTC, technical pending);
  the preview reported every later re-check as an unexplained "24 không đổi". Fixed: per-group reasons, approval notes,
  differences, current-library banner, selection tools, success message kept. No migration. Details:
  `docs/smart-template/IMPLEMENTATION_STATUS.md` ("HOTFIX ST-A.2"). Pushed as a0e3bd3 with founder approval.

## Phase 06 — SMART TEMPLATE · ST-A.2 FINAL Material Library V2.0 (2026-12-04)

- `MaterialContentSection` (24 groups), `MaterialSpecification`, `MaterialContentEvent` (migration `20261215090000`).
- Material page: 8-card grid (image, headline, emphasis, short / detailed description, four separate statuses, edit,
  replace / choose image, technical verification), specification panel (null = "Chưa có dữ liệu"), legacy V1.0 texts collapsed.
- Import V1.0 / V2.0 with modes FILL_MISSING (default) / UPDATE_SELECTED / REPLACE_MATERIAL; founder-only recording of the
  file's content approval; technical verification never derived. Details: `docs/smart-template/IMPLEMENTATION_STATUS.md`.
- STOP: ST-B not started.

## Phase 06 — SMART TEMPLATE · ST-A.1 Lean Premium UX refinement (2026-12-04)

- Project screen: desktop two columns (≈ 65 % "Nguồn hình ảnh & mẫu sản phẩm", ≈ 35 % "Thông tin sản phẩm", sticky);
  one column below the `lg` breakpoint. Image-source mode switch at the top (Commercial default for new projects;
  saved projects keep their mode). Commercial Mode shows Master Artwork only as a collapsed option.
- Sources: larger thumbnails, image options in a compact "Tùy chỉnh ảnh" menu, "Chọn từ kho hiện có" (re-uses stored
  files of other projects, no copy), unlink without deleting the original; grouping A (each image = one design) and B
  (several images = one design); no automatic same-design detection.
- Product info: name, theme, custom theme, Bali / Cừu / Silicon checkboxes, shape, sizes (several; approved Material
  Library sizes first; custom rectangle / square / round with diameter; remove), note, status.
- Material Library JSON import ("Nhập nội dung từ JSON" on Thư viện chất liệu): validate → preview per material →
  import as DRAFT (profile texts + headlines per section); founder file "HOMIES MATERIAL LIBRARY 1.0" is the test
  fixture (`tests/fixtures/material-library-v1.json`: 15 texts, 18 headlines, no technical-promise wording).
- Data: additive migrations `20261214090000_v142_material_claim_section.sql` (`MaterialClaim.section`) and
  `20261213090000_v141_project_sizes.sql` (`CommercialProject.sizes` JSONB array; existing
  rows `[]`, `widthCm` / `heightCm` untouched and mirrored from the first size on save). Applied locally only.

## Phase 06 — SMART TEMPLATE V1.3 FINAL · ST-A Foundation & Data Model (2026-12-04)

Details: `docs/smart-template/IMPLEMENTATION_STATUS.md`. Founder decisions 2026-12-04: 7th nav item "Smart Template"
(internal tabs), scope extended to commercial image production in this app, Phase 06 started with ST-A only.
- New: commercial projects (Commercial Mode default, Artwork Mode optional), product designs separate from their images,
  multi-upload / drag & drop, grouping, representative image, reorder, replace with history, archive (no delete),
  optional approved Master Artwork link (re-uses the approved file), material library BALI / CUU / SILICON (profile,
  verified sizes, images by category, sales copy / claims, founder approvals, history).
- Not in ST-A (planned ST-B…ST-G): Theme DNA / Theme Sync, renderer and 9 + 6 templates, M08, editor, autosave,
  Pattern Sync / Material Transfer, Style Learning, QC / approval of outputs, batch render, ZIP export.
- Verification (LOCAL): lint ✅, typecheck ✅, Vitest 511 / 511 (492 + 19), Playwright 48 / 48, production build ✅.
- STOP: ST-B is not started automatically.

## Phase 05.3 — FINAL LEAN UX: UNIFIED CREATIVE MODE (2026-12-04)

- Bước 1 is one interface: the "Chọn nhanh / AI đề xuất / Nhập thủ công" buttons and "Bắt đầu nhanh" are removed from
  the UI. Business functions are kept: the detailed manual form is served at `/y-tuong/moi?bieu-mau=thu-cong`; the AI
  Auto Brief panel and its actions stay in code (unrendered); stored `mode` values (GUIDED / AI_AUTO) are unchanged;
  Manual Provider Mode (export / import in later steps) is untouched.
- "Sáng tạo thông minh": creative elements default to AUTO; customers, palette, characters + motifs are collapsible
  categories with a "Khóa lựa chọn" lock; "AI đề xuất tất cả" sets unlocked fields to AUTO and collapses them (never
  specifications, confirmed text or locked choices; no request). Style is always visible: 6 cards, those with a
  confirmed reference image first; a card without one says so (no invented image); primary / secondary kept.
- No migration, no AI request added, Smart Score V3.0 and Core Rules unchanged. Verification: lint, typecheck,
  Vitest 492, Playwright 47, build.
- Gaps against the approved-design text (not implemented here, not redesigned): Vietnamese + international style
  names (the catalog has one name per style), "Summary Grid bốn cột" and "bố cục sáng tạo hai cột" (the summary is
  a two-column list and the creative categories are stacked), "danh mục chủ đề mở rộng" beyond the current catalog,
  and a reference image for every style (depends on confirmed references in Bộ nhớ HOMIES).

## Phase 05.3 — SMART ARTWORK EXTRACTOR V2.0 (V1.3.5, 2026-12-04)

- Root cause of distorted round rugs: the round pipeline used an AXIS-ALIGNED bounding box; "circle correction" resized
  that box to a square. A rug photographed at an angle is a ROTATED ellipse, so the stretch sheared characters and text
  along the wrong axes, and under perspective the design centre is not the ellipse centre (rings off-centre). The round
  alpha mask hid this. Local detection also missed rotated ellipses (box-fill test) and proposed a box.
- New method `ELLIPSE_RECTIFY` (`normalize/ellipse.ts`, pure): rotated-ellipse fit (moments + robust conic LSQ, boundary
  points), modes ROUND_CROP_ONLY / ROUND_AFFINE_APPROXIMATION (ellipse → circle along its axes, no net rotation) /
  ROUND_PERSPECTIVE_RECTIFICATION (only from a second ring concentric in the design: imaged centre + vanishing line from
  the conic pair; inconsistent rings → fallback to affine with a warning). OVAL keeps its proportions. One warp of pixels
  and mask (exact image of the fitted boundary), output ≤ 4096 px, radius = √(a·b) (no artificial upscaling).
- QC v2 (`normalize/qc.ts`, shared by preview and save): output geometry (canvas, diameters, centre, clipping outside
  the photo, mirroring) + internal geometry (frontal boundary, inner ring circularity / centring, concentric
  consistency). Status PASS / NEEDS_REVIEW / INSUFFICIENT_EVIDENCE / INVALID; thresholds in `QC_THRESHOLDS`. INVALID is
  never saved; other non-PASS results need the user's explicit acceptance (stored as `userAccepted`). The report stores
  processing version, mode used, transform matrix, measurements and limitations.
- Tab "Chuẩn hóa ảnh": A shape (auto local detection as a draft, never overwriting manual edits), B source (fit to
  viewport, zoom incl. < 100 %, pan, undo, reset) beside the real processed result (debounced live preview, stale runs
  dropped, review overlay: crosshair, centre, circle guide, diameters, concentric guides, inner ring), C quality review
  (method, status, ratio, warnings, API cost 0 đ), D sticky bar "Lưu và sang DNA & Smart Score" (one confirmation also
  records image type + shape). Rectangles: width × height sets the ratio automatically; square = 1:1. Advanced options
  collapsed (ellipse fine-tune, boundary-point fit, concentric ring, mask inset, output rotation, AI suggestion,
  save-only, flat replacement upload).
- Migration `20261211090000_v135_round_extractor.sql` (additive): method check + `v135` health key. No data change.
- Verification (ground-truth fixtures): affine recovery error < 12/255 vs > 2.5× for the legacy box stretch; perspective
  with rings: inner ring centre offset 0, circularity > 0.99 (affine leaves 8.7 % offset); off-centre motif and text
  layout preserved; oval stays oval; flat circle unchanged. lint, typecheck, Vitest 492, Playwright 44, build.
- Limitations: one ellipse cannot determine a perspective correction; the design rotation about the plane normal is
  unknown after perspective correction (user rotation in advanced); real founder photos (e.g. "Merry Christmas – Đàn
  hươu giữa vòng tuyết") were NOT available here and are not claimed tested; auto detection on textured floors /
  shadows may need manual edits.

## Phase 05.2 HOTFIX — Reference image editor & detail UX (V1.2.2, 2026-12-03)

- Root cause of the "green stage": `vector-effect="non-scaling-stroke"` was set on the SVG `<g>`; the property is not
  inherited, so the 2-unit stroke in the 0–1 viewBox (twice the image size) painted the whole photo opaque green. The
  image itself loaded (reproduced: `complete`, 1122×1402). Fixed on each shape; regression test in unit + E2E pixel check.
- Image lifecycle: LOADING / LOADED / ERROR (onLoad / onError + pre-hydration check), handles and overlay only on a
  loaded image, explicit error with "Tải lại ảnh" (new signed URL via refresh); preview / confirm disabled until loaded.
  Buckets stay private.
- Four-corner flattening never uses the photo ratio: the product ratio must be confirmed (3:2, 1:1, 3:1, 2:3, estimate
  from the corners, or custom W × H). "Hình tròn" merged into the ellipse method as a "khóa hình tròn" option.
- Colours: "Màu vùng sản phẩm" = displayed normalization palette (pixels outside the mask ignored); the stored reference
  palette is labelled by where it was measured (whole photo vs product region, `appliedPaletteOrigin`); memory
  suggestions use the normalization palette. Old palettes kept and listed in Lịch sử. No AI for colours.
- Detail page: 5 client tabs (Tổng quan, Chuẩn hóa ảnh, DNA & Smart Score, Đánh giá (tùy chọn), Lịch sử); panels stay
  mounted (no lost input, no refetch), `?tab=` kept; `items-start` grid (no stretched image card); print check hidden.
  Saving a normalization moves to the DNA tab when auto advance is on; nothing is run there.
- DNA comparison: changed fields only by default, "Chọn tất cả trường thay đổi", "Bỏ chọn tất cả", "Xem cả trường
  không thay đổi", full-width textareas for long values, one confirmation for the selected group; user values never
  pre-selected.
- No migration, no schema change, no AI call added. Verification: lint, typecheck, Vitest 479, Playwright 41, build.
- Limitation: verified with a synthetic real-size photo; the founder's actual photo on production is not yet checked.

## Phase 05.2 REFINEMENT — Smart Creative Brief contextual options (V1.2.1, 2026-12-03)

- Same 12 sections, same Creative Director. Catalog +91 SYSTEM options (9 business objectives, grouped customers,
  theme / line styles, grouped characters and motifs) and missing `group` / `defaultLanguage` attributes added to seed
  rows only (migration `20261210090000_v121_brief_catalog.sql`, additive, ON CONFLICT DO NOTHING).
- Per-field AI control AUTO / USER_SELECTED / CUSTOM / NONE (`fieldModes`, brief-1.1; brief-1.0 snapshots derive it);
  AUTO values are never sent as requirements; "Để AI đề xuất tất cả yếu tố sáng tạo" (no specs, no confirmed text);
  "Không sử dụng nhân vật"; per-artwork "Để AI đề xuất nội dung chữ" (brief approval blocked until the exact text is
  confirmed); language default by theme (Giáng sinh EN, Tết VI, Gia đình VI) without overwriting confirmed text.
- Memory retrieval: theme filter first (Tết never suggested for Christmas unless "Tham khảo chéo chủ đề"), confirmed
  references with an image, rank theme 40 / Smart Score 25 (current rubric only) / style 20 / line 10 / diversity 5,
  max 5, normalized artwork preferred with labelled fallbacks; no AI.
- Lists show 8 options first with "Xem thêm", search and custom values. Sticky action bar (name auto-suggested and
  editable, line, theme, artworks, references, validity, main action).
- Verification: lint, typecheck, Vitest 474, Playwright 38, build.


## Phase 05.3 — ECOMMERCE LEAN CORE RULES V3.0 (Lean Premium V1.3, 2026-12-03)

Details: docs/CORE_RULES_V3.md.

### Delivered (IMPLEMENTED)
- Core Rules V3.0 (HM-R01..R04 soft = Smart Score criteria; HM-R05 hard = Tiêu chuẩn HOMIES from existing QC + human
  checks, shown in Artwork Studio step 6, HOMIES designs only).
- Smart Score V3.0 (30/20/20/30) in the same single LEAN request; learning value comment only; older scores kept,
  labelled and never compared directly; `CoreRuleVersion` (V1.0 history, V3.0 active).
- Production / print features retired from the interface; DPI / print checks no longer computed for new reports.

### Verification (local)
lint, typecheck, Vitest 469, Playwright 35 (twice; one flaky image-step race found and fixed), build.

### Known limitations
- Live LEAN V3.0 scoring with OpenAI / Gemini unverified (mock / fake providers in tests).
- Existing references keep their V1.0 scores until the founder re-runs LEAN (no automatic re-scoring).


## Phase 05.2 — SMART DESIGN EXPERIENCE (HOMIES AI Design Studio LEAN PREMIUM V1.2, 2026-12-03)

Details, reproduced defects and the checklist: docs/SMART_DESIGN_V12.md.

### Delivered (IMPLEMENTED)
- Fixed (reproduced first): EXIF-oriented dimensions, photo-ratio tags, invalid region geometry.
- Local Smart Shape Detection (no AI), shape-aware editor (circle, pan, undo, before/after, shape override), QC with
  "Cần xác nhận", variants incl. manual flat upload, existing reference repair, library labels and toggle, stale marking.
- Smart Creative Brief: Chọn nhanh / AI đề xuất / Nhập thủ công, 164-option catalog for six lines, dependent options,
  style and palette cards, per-artwork text (VI / EN / bilingual / no text) and size, memory suggestions, Quick Start,
  creative direction A / B / C, catalog management in Bộ nhớ HOMIES.

### Verification (local)
lint, typecheck, Vitest 465 (+29), Playwright 35 (+4), build.

### Known limitations
- Detection accuracy on real photographs and live AI Auto Brief cost are UNVERIFIED.
- Migration applied to SUPPER-APP on 2026-12-03 (backup `backups/cloud-2026-12-03T07-40-52/`); health reports `v120`.


## Phase 05.1 — LEAN PREMIUM OPTIMIZATION (HOMIES AI Design Studio LEAN PREMIUM V1.1, 2026-12-03)

Details, schema, coverage tables and the implementation checklist: docs/LEAN_PREMIUM_V11.md.

### Delivered (IMPLEMENTED)
- HOMIES Smart Score `smart-1.0` (5 criteria, 100 points, computed totals, partial coverage, ranks only when complete).
- LEAN mode (compact DNA + Smart Score in ONE request) inside the existing DNA engine; DEEP preserved and optional.
- Cost control: cache key with rubric/schema/mode/model/effort/region, reuse setting, batch budget enforced per item,
  reasoning tokens, provider request id and pricing snapshot recorded; manual LEAN export/import with full limits.
- Global loading: route progress, segment skeletons, studio error boundary, LoadingButton, ProcessingStatus,
  BatchProgress, Empty/Error states, image error fallback, reduced motion.
- Auto step navigation: reference creation (6 sections), Creative Director (3 transitions), Artwork Studio (2).
- Library: score / rank / confidence / commercial status on cards, score filters, sorting, new-reference highlight.
- Settings inside Cài đặt (no new menu): LEAN default, models per mode, reuse, batch budget, workflow preferences.

### Verification (local)
lint, typecheck, Vitest 436 (+33), Playwright 31 (+6), build.

### Known limitations
- Live LEAN cost (target 500–1,000 VND / image) and real-image score quality are UNVERIFIED (no paid call made).
- Migration applied to SUPPER-APP on 2026-12-03 (backup `backups/cloud-2026-12-03T05-07-20/`); health reports `v110`.


## Phase 05.1: Product background removal / reference normalization (2026-12-03)

Details and measured quality: docs/REFERENCE_NORMALIZATION.md.

### Delivered (IMPLEMENTED)
- Pure TypeScript geometry (homography + bilinear, rectangle, ellipse, polygon masks) shared by browser preview and
  server render; Sharp for decoding / PNG / previews. No OpenCV.js, GPU, Python or paid service.
- Region editor on the reference detail page (4 corners, rectangle, ellipse, polygon, zoom, reset, browser preview,
  confirmation), optional AI region suggestion with the existing vision providers (budget, cache, reconciliation).
- Immutable history (`ReferenceRegionDetection`, `ReferenceNormalization`), displayed output pointer, protected storage.
- Library cards and detail page prefer the confirmed normalized artwork; views original / normalized / before-after.
- Smart colour on product pixels only; colour percentages always sum to 100 %.
- Batch processing of confirmed regions on the "Phân tích DNA nhiều ảnh" page.
- Fix found while testing: the DNA batch page embed `ReferenceArtworkAnalysis(count)` became ambiguous after V1.0.1
  (two foreign keys) → PGRST201; now uses the explicit foreign key.

### Verification (local)
lint, typecheck, Vitest 403 (+19: 11 acceptance/geometry, 7 integration, 1 security), Playwright 25 (+2), build.

### Known limitations
- Quality measured on synthetic images only (see the table in REFERENCE_NORMALIZATION.md); real photographs unmeasured.
- Live AI region suggestions unverified; ellipse → circle is an opt-in affine approximation.
- Migration applied to SUPPER-APP on 2026-12-03 (backup `backups/cloud-2026-12-03T04-13-55/`); health reports `phase051`.


## Hotfix 2026-12-03: JSON schema synchronization (all AI modules)

Real failure: a ChatGPT answer was rejected for `typography.language` (> 40 characters) and
`typography.unexpectedWatermarks[0]` (> 120 characters). Root cause: `toProviderJsonSchema` removes `minLength` /
`maxLength` (not every provider's strict mode accepts them), and that stripped schema was also used for the MANUAL
prompts of the Creative Director, Master Design Brief, rule extraction and Artwork Evaluation; the DNA analyzer had a
second, separately built schema and no explicit per-field instruction. The model therefore never saw most limits.
Fix: one source per module (`src/modules/creative/schemas.ts`): `toDocumentedJsonSchema` (all limits, nested fields
included) for manual exports, `toProviderJsonSchema` derived from it (lengths removed only), and `schemaLimitsBlock`
(every constrained field path + "TUÂN THỦ TUYỆT ĐỐI" instruction) appended to provider and manual prompts. Validation
unchanged: nothing is truncated; an answer over a limit is rejected with the exact path and the form keeps its state.
DNA prompt `dna-1.2`. No database change. Verified: lint, typecheck, Vitest 384 (+38 schema-sync tests covering 6
schemas), Playwright 23, build.

## Hotfix 2026-12-02: DNA Analyzer manual JSON import (V1.0.1)

Root cause (reproduced with Playwright): the manual-import panel was a `<form>` nested inside the "Thêm tham chiếu"
form. The browser submitted it natively (GET `/bo-nho/moi?rawJson=…`): full page reload, selected file / JSON / source /
model / confirmation lost, the server action never ran, so no error was shown (and the JSON leaked into the URL).
Fix: no nested form (controlled fields, `type="button"`, Enter blocked, no `name` attributes); validation with exact
field paths in Vietnamese (`src/modules/dna/manual-json.ts`), Markdown fences / surrounding text accepted, syntax errors
with line and column, image-mismatch check against the image the prompt was exported for, exported JSON Schema now
carries the real limits, lists normalized without silent truncation, no route refresh for unsaved uploads, prompt
`dna-1.1` handles commercial product photographs (background / marketplace banners reported separately).
No database change. Verified: lint, typecheck, Vitest 346, Playwright 23 (new manual-import flow), build.

## Hotfix 2026-12-01: OpenAI provider timeout and structured responses

Root causes, changes and live-check command: docs/AI_PROVIDER_CONFIGURATION.md §8. Verified locally: lint, typecheck,
Vitest 332 (308 + 24 new: request shape, reasoning effort, no retries, error classification, incomplete responses,
unknown billing outcome, duplicate prevention, reconciliation, budget), Playwright 22, build. No paid call made.
Pushed to GitHub with V1.0.1 (founder approval, option A). ✅ Live OpenAI text smoke test passed (gpt-6.2-sol, reasoning low, 5.8 s, ~19 VND, exact Vietnamese text). ⏳ CB11 concept run awaits founder authorisation. The existing cloud timeout row
(2026-12-01 10:38 UTC, 240.97 s, possibly two billed attempts) is FAILED/not counted and cannot be edited by the app:
check the OpenAI Usage page for that time.

## V1.0.1: HOMIES Artwork DNA Analyzer (2026-12-01) — V1.0.1-rc.1

Feature extension of Bộ nhớ HOMIES (not a new phase, no new navigation item). Details: docs/ARTWORK_DNA_ANALYZER.md,
docs/HOMIES_TAG_STANDARD.md.

### Reused
Phase 04 `VisionEvaluationProvider` (OpenAI / Gemini / Mock, no SDK retries), Phase 02 output parsing and cost
estimate, shared monthly budget (`reserve_ai_usage` / `complete_ai_usage`), image validation (Sharp), private storage
adapters, `requireMember` / `hasRole`, writer RLS (`is_app_writer`), reference form and detail page, Phase 02 retrieval.

### Delivered (IMPLEMENTED)
- Deterministic measurement + dominant palette from real pixels (`src/modules/dna/image-dna.ts`).
- One structured DNA request (`dna-1.0`) with strict Zod / JSON Schema validation and post-processing (`analyze.ts`,
  `schemas.ts`); modes MANUAL (export prompt / import JSON), AI_STANDARD, optional AI_CROSS_CHECK; labelled MOCK.
- Smart Tag Engine: controlled vocabulary (10 categories), NFC / lowercase / whitespace / duplicate normalization, synonyms
  for AI suggestions, combo / ratio / size tags refused, measured ratio tag (`tags.ts`); tag editor component.
- Thêm tham chiếu: analyse before saving, fill empty fields only, edit, save; analyses linked by checksum.
- Reference detail: history, re-analysis, compare old / new, field-by-field apply with explicit confirmation.
- Batch page (sequential, estimate, cancel), Cài đặt → Phân tích DNA tham chiếu (ceiling 5,000 VND/image default).
- Migration `20261205090000_v101_artwork_dna.sql`: `ReferenceArtworkAnalysis` (immutable, RLS), confirmed DNA columns on
  `ReferenceArtwork`, `apply_reference_dna`, `link_reference_analyses`, `app_health.dnaAnalyzer`.
- Retrieval uses confirmed main subject / motifs / secondary styles; context snapshot carries `confirmedDna`.

### Verification (local Supabase stack, 2026-12-01)
| Check | Result |
|---|---|
| `pnpm lint`, `pnpm typecheck` | clean |
| Vitest | 308 passed (279 previous + 29 new: 14 unit, 14 integration, 1 security) |
| Playwright | 22 passed (21 previous + DNA flow) |
| `pnpm build` | OK |
| Paid API calls | none (fake paid providers in tests) |

### Acceptance criteria
| # | Criterion | Status |
|---|---|---|
| 1–2 | Upload actual artwork; technical metadata measured | ✅ tested (dimensions, size, format, checksum, ratio, palette) |
| 3 | AI proposes structured metadata | ✅ with Mock / fake providers; ⏳ live providers UNVERIFIED |
| 4–5 | Tags normalized; every field editable | ✅ |
| 6 | Existing reference images analysed | ✅ (stored original, checksum verified) |
| 7–9 | Originals, founder scores, Golden status unchanged | ✅ tested |
| 10 | Confirmed metadata used in retrieval | ✅ tested (unconfirmed suggestions excluded) |
| 11–12 | Cost controlled and logged; duplicates prevented | ✅ tested (ceiling, confirmation, cache, key reuse, concurrent request) |
| 13–14 | History preserved; RLS / authorization | ✅ tested (immutable, VIEWER / outsider refused) |
| 15 | Tests and build | ✅ |

### Known limitations
- Live OpenAI / Gemini DNA analysis UNVERIFIED (needs an authorised live test, ~one image).
- New-upload analysis on Vercel is limited to files ≤ 4.5 MB (request body limit); stored references are not affected.
- No AI scoring of references; no palette-based retrieval; batch runs only while the page stays open.
- `HM-GOLDEN-SEASONAL-001` still has no uploaded original on the cloud, so it cannot be analysed until the founder uploads it.


## Phase 05: Master Artwork Library & Release (2026-12-01) — V1.0.0-rc.1

### Previous phases (verified before changes)
| Check | Result |
|---|---|
| Git | clean, in sync with `origin/main` at `17ebedd` |
| Tests before changes | Vitest 266/266, Playwright 21/21 (Phase 04 report); re-run after Phase 05: all pass |
| SUPPER-APP | Phases 01–04 applied (`supabase:check` all PASS); sign-up OFF; 1 FOUNDER; 1 project, 1 reference, 0 versions, 0 approvals, 0 storage objects; HM-EXP-0001 and HM-GOLDEN-SEASONAL-001 (AWAITING_UPLOAD) intact |
| Vercel | `https://congtrang-design.vercel.app/api/health` ok incl. `phase04` (Phase 04 code deployed) |
| Live AI | never called (no paid request in any phase) |
| Release blockers found in earlier phases | none critical; role model had no read-only role and members could change protected settings → fixed in Phase 05 (roles) |

### Delivered (IMPLEMENTED)
- Migration `20261204090000_phase05_library_release.sql`: roles (VIEWER, writer policies, founder-only settings / founder
  evaluations / rule confirmation), atomic identifiers, MasterCollection / MasterArtwork / events / export log, library
  trigger from approvals (backfill), print-status workflow, archive, export guard, storage breakdown, health `phase05`.
- Kho Artwork: grid/list, search, filters (line with counts, collection, style, tag, date, score, print, status), sort,
  pagination, detail page (preview/zoom, specs, assessments, QC, source, version / approval / handover / event history,
  collection, related), founder metadata edit, spec check, sample approval, archive/restore.
- Exports: original (signed URL, byte-identical), preview, production derivative (downscale-only, sRGB/DPI metadata, no
  CMYK), packages (ZIP ≤ configurable limit or manifest + individual files), handover manifest schema 1.0 (validated),
  README (VI), internal quality summary; external profile excludes founder notes; all exports logged.
- Cài đặt: print specifications, ZIP limit, operational status (CONFIGURED / NOT_CONFIGURED / AVAILABLE / UNAVAILABLE /
  LIVE_UNVERIFIED), role display; dashboard release metrics with denominators.
- Scripts: `pnpm backup:cloud` (read-only, checksums + row counts), `pnpm restore:verify-local` (local drill),
  `add-member --role VIEWER`. Security headers. `.env.production.example`. Version `1.0.0-rc.1`.
- Docs: MASTER_ARTWORK_LIBRARY, ARTWORK_EXPORT_STANDARD, COMBO_IMAGE_FACTORY_HANDOVER, PRODUCTION_DEPLOYMENT,
  BACKUP_AND_RESTORE, SECURITY_RELEASE_REVIEW, USER_GUIDE_VI, UAT_CHECKLIST, RELEASE_NOTES_V1.0 (new); CLAUDE, README,
  PROJECT_SCOPE, ARCHITECTURE §4.5, SUPABASE_DEPLOYMENT §2c, QUALITY_STANDARD, FOUNDER_KNOWLEDGE, AI_PROVIDER_CONFIGURATION.

### Verification
| Level | What | Result |
|---|---|---|
| TESTED LOCALLY | lint / typecheck / build (cloud env) | ✅ |
| TESTED LOCALLY | `supabase db reset` + Vitest | ✅ 19 files, **279 tests** (Phase 05: 7 integration, 5 unit, 1 security) |
| TESTED LOCALLY | Playwright | ✅ **21 tests** (full flow incl. library, original export with checksum, blocked incomplete combo) |
| TESTED LOCALLY | Scenario A (single → approval → library → original export → checksum) | ✅ E2E + integration |
| TESTED LOCALLY | Scenario B (combo 3: incomplete blocked → 3 approvals → package → file count, manifest, checksums) | ✅ integration |
| TESTED LOCALLY | Scenario C (viewer cannot approve / generate / spend budget; staff cannot change settings; anonymous cannot read images; approved files cannot be overwritten) | ✅ integration |
| TESTED LOCALLY | Scenario D (storage failure, provider timeout, duplicate paid request, incomplete / tampered export; approved data survives) | ✅ integration (Phase 04 + 05 tests) |
| VERIFIED ON CLOUD | backup of SUPPER-APP (read-only) + restore drill on local | ✅ 3/3 files, 35/35 tables (no image files exist yet) |
| VERIFIED ON CLOUD | Phase 05 migration (founder-approved, after backup) | ✅ `supabase:check` all PASS; cloud smoke 39/39, no trace |
| VERIFIED WITH REAL API | any provider | ⏳ UNVERIFIED |

### Release gates
| Gate | Status |
|---|---|
| DEVELOPMENT_COMPLETE | ✅ |
| CLOUD_VERIFIED | ✅ migrations 01–05, auth, RLS, private storage verified on SUPPER-APP (check + smoke) |
| MANUAL_PRODUCTION_READY | ⏳ code pushed for deployment; needs UAT section A on production |
| AI_PRODUCTION_READY | ⏳ no live provider verified; commercial hosting plan not confirmed (Vercel Hobby is non-commercial) |
| BUSINESS_VALIDATED | ⏳ needs founder evaluations of real artwork (UAT section B) |

### Known limitations
1. Live OpenAI/Gemini (creative, image, vision) unverified.
2. Vercel: 4.5 MB request/response bodies (large uploads, ZIP > 4 MB, large production files), 300 s max duration on
   Hobby, ephemeral disk; Hobby plan is non-commercial per Vercel Terms.
3. Library filtering in memory (≤ 2,000 records). No CSP header; no app-level rate limiting (documented).
4. Restore drill has not yet checked real image files (none in the cloud). No scheduled backup is active.
5. CMYK conversion, bleed/safe-margin application and physical print validation are human/supplier steps.
6. External archival of rejected candidates is manual (documented); the app never deletes originals.
7. Quality targets (95–100) are not claimed: no real founder evaluations of generated artwork exist yet.

## Phase 04: Quality Control & Approval (2026-12-01)

### Previous phases and cloud (verified first)
| Check | Result |
|---|---|
| Git | clean at `59cfb60` (Phase 03 + cloud activation + login fix), 3 commits ahead of `origin/main` (not pushed) |
| Phase 01–03 code | inspected: migrations, RLS, private buckets, candidates/versions, Manual/OpenAI/Gemini image providers, image processing, budget, jobs |
| Phase 01–03 tests (before changes) | Vitest 218/218, Playwright 19/19 |
| SUPPER-APP | Phase 01–03 migrations applied; sign-up OFF; 1 FOUNDER; golden image AWAITING_UPLOAD; Vercel `/api/health` ok |
| Live image providers | still UNVERIFIED (no paid call ever made) → Phase 04 developed with Mock + Manual |
| Decision | Phase 04 built and verified on the isolated local stack; **no cloud write** (migration push needs founder approval) |

### Delivered (IMPLEMENTED)
- Migration `20261203090000_phase04_quality_control.sql` + seed: 9 tables with RLS, founder-only policies, immutability
  triggers, SQL final gate (`approval_gate`) enforced by the approval trigger, approval / revocation / collection /
  golden-promotion / rubric / rule-proposal / reservation functions. Additive.
- Deterministic technical QC on actual stored bytes (14 checks + text + signature + print placeholders), Vietnamese
  exact-text (NFC, diacritic-level diff), HOMIES signature checks, mandatory human confirmations.
- VisionEvaluationProvider: Mock, Manual (export/import with attestation), OpenAI, Gemini (official SDKs, no retries);
  Standard, Premium cross-check (independent, disagreement flagged at 8 points), optional adjudication.
- Founder evaluation (explicit scores, signals, decision), blind pairwise preference, thumbnails, before/after,
  Golden comparison, recommendations (deterministic first), bounded automatic loop (off by default, ≤ 2 cycles).
- Version-specific approval with override reason, revocation audit, collection approval, Golden Reference promotion
  without file duplication, rubric versions for all product lines (DRAFT until founder activation), AI ↔ founder
  alignment, rule proposals from artwork evaluations, dashboard quality metrics with denominators.
- UI: Artwork Studio Bước 6, Bộ nhớ HOMIES → Đánh giá artwork, Cài đặt → Kiểm duyệt; still 6 navigation items.
- Docs: HOMIES_QUALITY_CONTROL, AI_VISUAL_EVALUATION, FOUNDER_ALIGNMENT, QUALITY_LOOP, APPROVAL_WORKFLOW (new);
  CLAUDE, README, ARCHITECTURE §3/§4.4, PROJECT_SCOPE, QUALITY_STANDARD, FOUNDER_KNOWLEDGE, AI_BUDGET_CONTROL,
  SUPABASE_DEPLOYMENT §2b.

### Verification
| Level | What | Result |
|---|---|---|
| TESTED WITH MOCK | Mock vision + scripted fake paid providers (no network): evaluation, invalid output, timeout, cross-check, budget | ✅ |
| TESTED LOCALLY | lint / typecheck | ✅ / ✅ |
| TESTED LOCALLY | `supabase db reset` (all migrations from scratch) + `pnpm test` | ✅ 17 files, **266 tests** (Phase 04: 27 integration, 21 unit, 1 security) |
| TESTED LOCALLY | `pnpm test:e2e` | ✅ **21 tests** (incl. full QC → approval → knowledge flow, settings/rubrics) |
| TESTED LOCALLY | `pnpm build` (cloud env) | ✅ |
| VERIFIED ON CLOUD | Phase 04 migration (applied 2026-12-01 after sign-up OFF check + backup) | ✅ `supabase:check` all PASS; cloud smoke 39/39, no trace left |
| VERIFIED ON CLOUD | Phase 04 workflow with real cloud data | ⏳ not exercised yet |
| VERIFIED WITH REAL API | OpenAI / Gemini vision evaluation, cross-check | ⏳ **IMPLEMENTED — LIVE API UNVERIFIED** |

### Acceptance criteria
| # | Criterion | Status |
|---|---|---|
| 1 | Previous functionality preserved | ✅ all earlier tests pass |
| 2–4 | Technical QC on real files; Vietnamese text checks; HOMIES checks | ✅ |
| 5–6 | AI evaluation providers; independent assessment | ✅ implemented; live UNVERIFIED |
| 7–9 | Founder assessment; cross-check; visible disagreement | ✅ |
| 10–12 | Rubric versions preserved; actionable recommendations; new versions re-evaluated | ✅ |
| 13 | Budget limits enforced | ✅ (project ceiling + shared monthly budget, concurrent test) |
| 14–16 | Rules need founder confirmation; Golden promotion; combo completeness | ✅ |
| 17–19 | Blocking QC prevents approval; version-specific audited approval; approved originals protected | ✅ |
| 20 | Tests + production build | ✅ |
| Prod | cloud migration, real provider execution, hosting strategy, human quality validation | ⏳ pending |

### Known limitations
1. Live OpenAI/Gemini visual evaluation is unverified (model must accept images; request shapes follow Phase 02).
2. Exact text and brand on pixels depend on human confirmation; AI recognition is only an aid.
3. QC reports are written by the server code; a member could forge one through the API (other gate conditions are
   still re-checked by the database trigger).
4. The evaluated image is the stored ≤ 1600 px WebP preview (fine print may be less legible to the model).
5. The automatic loop is browser-driven; long steps need a host allowing ~3-minute requests.
6. Physical print validation is PENDING (no supplier specification yet; DPI check is configurable but unset).
7. Alignment metrics need real paired data; currently "Chưa đủ dữ liệu đánh giá."
8. Review states are derived, not stored (by design).

### Phase 05 readiness
Implementation ready locally and on SUPPER-APP (migration applied 2026-12-01). Before Phase 05 / production use: deploy the new
code to Vercel, upload the HM-GOLDEN-SEASONAL-001 image, configure a vision-capable model + prices, run one authorised live
evaluation per provider, and evaluate real artworks to build alignment data.

## Phase 03: Premium Artwork Engine (2026-12-01)

### Previous phases and cloud (verified first, read-only)
| Check | Result |
|---|---|
| Git | clean at `9c2aa93`; Phase 01, 02, 02.1 commits present |
| SUPPER-APP migrations | 6/6 Phase 01–02 applied (`migration list --remote`) |
| Member / Auth | 1 confirmed user, 1 FOUNDER member ✅ · **public sign-up still ON** ❌ |
| Golden reference image | still AWAITING_UPLOAD (not uploaded to the cloud) |
| Cloud data | no projects, briefs or usage yet |
| Keys in `.env.local` | OPENAI_API_KEY set (value not read/printed) · GEMINI_API_KEY empty |
| Decision | cloud activation incomplete → **no remote writes**; Phase 03 developed and verified on the local stack; Phase 03 migration **not** pushed |

### Delivered (IMPLEMENTED)
- Migration `20261202090000_phase03_artwork_engine.sql` (+ seed `…090100`): 8 tables with RLS/policies and protection
  triggers, `homies-candidates` private bucket and policies, job/budget/version/decision SQL functions,
  `AiUsageLog.chargeAssumed` + shared spend definition. Additive.
- ImageProvider abstraction: Mock, OpenAI (Images API, official SDK), Gemini (generateContent + imageConfig, official SDK),
  Manual workflow; capability profiles from the official docs (2026-12-01), structured errors, no SDK auto-retries.
- Artwork Studio (5 steps, inside the existing "Artwork Studio" nav item; still 6 nav items): approved-brief list,
  immutable confirmation, mode/provider/estimate, bounded-step runner with early stop, retry-failed-only, reconcile
  unknown, recover stored results, gallery + side-by-side + blind mode + full-screen zoom, version history + before/after,
  provider refinement + manual revision, exact Vietnamese text layer (bundled OFL fonts, cmap-verified), HOMIES signature,
  crop/pad (never stretch), favourite/shortlist/reject/archive/select-for-review with reasons.
- Combo: per-plan tabs, independent confirmations/jobs/candidates, expected vs actual, missing artworks listed, an
  existing artwork usable as a collection reference.
- Budget: shared monthly budget, per-attempt atomic reservation, concurrency limit 2, 12 ops/project, BLOCKED rows,
  actual cost from token usage, possibly-charged failures counted.
- Storage: quota monitoring (70/85/95 %), pre-generation and pre-upload checks, local recovery copies.
- Settings: image providers (status, model, quality/size, max cost per image, token prices), Studio limits, storage per bucket.
- Live smoke command `pnpm smoke:image` (manual, paid, single request, disabled by default).
- Docs: PREMIUM_ARTWORK_ENGINE, IMAGE_PROVIDER_SETUP, ARTWORK_VERSIONING, AI_BUDGET_CONTROL, STORAGE_MANAGEMENT (new);
  CLAUDE, README, PROJECT_SCOPE, ARCHITECTURE §3/§4.3, AI_PROVIDER_CONFIGURATION, SUPABASE_DEPLOYMENT §2a, ROADMAP.

### Verification
| Level | What | Result |
|---|---|---|
| TESTED WITH MOCK | MockImageProvider + fake paid providers (no network) for budget, unknown outcome, retry, recovery, premium | ✅ |
| TESTED LOCALLY | `pnpm lint` / `pnpm typecheck` | ✅ / ✅ |
| TESTED LOCALLY | `pnpm test` (local Supabase) | ✅ 15 files, **218 tests** (Phase 03: 48 new: 20 integration, 3 security, 25 unit) |
| TESTED LOCALLY | RLS mutation check (RLS off on `ArtworkVersion`, then `ArtworkCandidate`) | ✅ security test failed both times; passed after restore |
| TESTED LOCALLY | `pnpm test:e2e` (production build on local stack) | ✅ **19 tests** (incl. full Studio flow and settings) |
| TESTED LOCALLY | `pnpm build` (with `.env.local` = cloud env) | ✅ |
| VERIFIED ON CLOUD | Phase 01–02 state, member, migration history, `/api/health` of the new build against SUPPER-APP | ✅ read-only; health reports `phase03: false` + candidates bucket missing (expected) |
| VERIFIED ON CLOUD | Phase 03 migration (applied 2026-12-01 after sign-up OFF + backup) | ✅ `supabase:check` all PASS (Phase 03 + private `homies-candidates`); cloud smoke 39/39, no trace left |
| VERIFIED ON CLOUD | Phase 03 generation flow with real data | ⏳ not exercised on the cloud (no paid call; golden image not uploaded) |
| VERIFIED WITH REAL API | OpenAI Image, Gemini Image | ⏳ **UNVERIFIED**: no paid call was made; run `pnpm smoke:image …` when authorised |

### Acceptance criteria
| # | Criterion | Status |
|---|---|---|
| 1 | Existing application functional | ✅ all previous tests pass |
| 2 | Approved Phase 02 briefs used | ✅ (unapproved briefs refused by trigger) |
| 3 | Manual imports | ✅ |
| 4 | Provider interfaces | ✅ |
| 5–6 | OpenAI / Gemini integration implemented | ✅ implemented, tested with simulated SDK clients; live UNVERIFIED |
| 7 | Candidate comparison | ✅ |
| 8–9 | Combo plans independent; missing tracked | ✅ |
| 10–12 | Versions preserved, refinement, originals never overwritten | ✅ (DB triggers + write-once storage, tested) |
| 13–14 | Vietnamese text layer; safe signature | ✅ |
| 15 | Technical validation | ✅ basic (no print-ready claim) |
| 16–17 | Budget enforced; duplicate charges prevented where possible | ✅ (concurrent reservation test) |
| 18 | Private storage + RLS verified | ✅ locally; cloud pending migration |
| 19 | Storage limits respected | ✅ |
| 20 | Local regression + build | ✅ |
| Prod | Cloud activation, real provider smoke tests, deployment execution strategy | ✅ cloud migration applied, sign-up OFF · ⏳ live APIs unverified; hosting not chosen |

### Known limitations
1. Live OpenAI/Gemini behaviour (model availability, exact params accepted, real latency, usage fields, moderation) is
   unverified. Gemini uses `generateContent`; Google's newer docs also describe an Interactions API.
2. Per-image prices for gpt-image-2.5/2.6 are not published as a table. The founder must set a conservative maximum per image.
3. Execution is browser-driven (no background worker). Closing the page stops generation, and long steps need a host that allows
   ~3-minute requests.
4. Recovery copies need a persistent disk; on serverless hosts an upload failure after a paid call may be unrecoverable
   (reported, never re-billed automatically).
5. Manual multi-upload is limited to ~32 MB per submission (server-action body limit).
6. Character consistency across a combo is not guaranteed; references only guide the provider.
7. No AI checks of the rendered Vietnamese text (Phase 04). Mode A text must be checked by eye.
8. Freeing storage is a manual owner operation (no deletion in the app).
9. ~~Cloud lacked the Phase 03 schema~~: resolved 2026-12-01 (migration applied; `/api/health` reports `ok`).

### Phase 04 readiness
Engine ready locally and on SUPPER-APP (sign-up OFF and migration applied 2026-12-01). Before Phase 04: upload the golden image, configure at least one image provider (model + max cost per image), and run one authorised
`pnpm smoke:image` per provider.

## Phase 02.1: Supabase Cloud activation (2026-12-01)

### Inspection (actual state, not assumed)
| Check | Result |
|---|---|
| Project | ref `pxgtkyzdrmbgqwpcxhox` = **SUPPER-APP** (URL in `.env.local` = CLI-linked project = only project in the account), ACTIVE_HEALTHY, Postgres 17 |
| Supabase CLI | 3.4.0, logged in (`--remote` targets the linked project; CLI 3.x defaults to local) |
| Migration history (before) | **all 6 HOMIES migrations already applied** (by the founder after Phase 02) |
| `db push --dry-run` | "Remote database is up to date": nothing pushed, nothing replayed or repaired |
| Schema drift (cloud dump vs local build of the same files) | none: 1,392/1,392 lines identical |
| Remote tables | 18 HOMIES tables in `public`, all RLS + policies; no unrelated apps, tables or buckets |
| Data | 6 product lines, HM-EXP-0001 (founder + separate AI_HISTORICAL), HM-GOLDEN-SEASONAL-001 AWAITING_UPLOAD, rubric v0.1 PROPOSED, 4 settings, 0 rules, 0 projects, 0 usage |
| Storage | `homies-references` (private, 30 MB, PNG/JPEG/WebP), `homies-previews` (private, 5 MB, WebP), 0 objects |
| Auth | email provider on; **public sign-up ON**; min password 6; **0 users, 0 members** |
| Security advisors | no errors; 3 intentional warnings (`app_health`, `is_app_member`) |
| Backup before any change | `backups/20261201-pre-phase02.1/` (schema, data, migration history; git-ignored) |

### Changes made
- **No database change.** No migration pushed, no seed re-run (data already correct), no setting changed.
- Environment indicator: **SUPABASE CLOUD** / **LOCAL DEVELOPMENT** in the sidebar and login page; `/api/health`
  reports `environment`. Derived from the URL host; no URL or key is displayed.
- `pnpm supabase:smoke-cloud --confirm-cloud` (`scripts/smoke-cloud.ts`): non-destructive cloud smoke test.
- Docs: SUPABASE_DEPLOYMENT (rewritten: verified state, founder account, roles, backup/recovery, local vs cloud),
  README, CLAUDE.md, SUPABASE_SETUP (CLI 3.x `--remote` flags).
- Tests: unit test for the indicator; E2E checks the LOCAL badge and health `environment`.

### Cloud smoke test (SUPPER-APP, non-destructive): 39 passed, 0 failed
Anonymous denial · non-member denial (signed in; reads 0 rows, inserts and write functions refused with 42501) ·
member sign-in · six product lines · HM-EXP-0001 founder + separate AI scores · Golden Reference metadata · settings ·
rubric · private storage (upload, no overwrite, non-image refused, byte-identical signed URL, public/anon/non-member
refused) · knowledge retrieval · Manual provider package · Phase 02 workflow (project HM-PRJ-0001 → manual concepts →
selection → manual brief v1 → approval → 3 combo plans with byte-identical exact texts → 12 prompts byte-identical to
the Prompt Factory → export) · immutability and duplicate-request guards · production app started twice against the
cloud (health CLOUD, login page, badge, HM-EXP-0001 visible, non-member refused) · data persists across restart ·
cleanup verified (counts, checksums, users, storage identical to before).

The Phase 02 write workflow ran inside a transaction that is always rolled back (with a commit guard), because Phase 02
history rows are immutable and committed smoke rows could not be removed. Temporary users and the probe file were
deleted. Independent check after the run: 0 users, 0 members, 0 projects, 0 usage rows, 0 storage objects.

### Local regression (local Supabase stack, not the cloud)
| Check | Result |
|---|---|
| `pnpm lint` / `pnpm typecheck` | ✅ / ✅ |
| `pnpm test` | ✅ 13 files, 169 tests |
| `pnpm test:e2e` | ✅ 17 tests |
| `pnpm build` (with `.env.local` = cloud) | ✅ |

### Acceptance status
| Criterion | Status |
|---|---|
| Correct SUPPER-APP project verified | ✅ |
| All required migrations applied; required tables exist | ✅ (applied before 02.1; verified) |
| Private buckets exist | ✅ |
| Six product lines; initial founder knowledge preserved | ✅ |
| RLS verified against cloud | ✅ (anon, signed-in non-member, member) |
| Application reads and writes cloud data | ✅ reads committed; writes verified via storage (committed + removed) and a rolled-back transaction |
| Phase 02 data persists in cloud | ⚠️ persistence of knowledge across app restart verified; Phase 02 rows were deliberately not committed (immutable) |
| No unrelated data modified; no test contamination; no paid calls | ✅ |
| Regression tests pass | ✅ |
| **Authentication with the founder's own account** | ⏳ **PENDING**: no founder account exists yet (mechanism verified with temporary accounts) |
| **Public sign-up disabled** | ⏳ **PENDING** founder action (dashboard toggle; data is protected by AppMember meanwhile) |

### Known limitations
1. Founder account and sign-up switch are founder actions (docs/SUPABASE_DEPLOYMENT.md §5).
2. No Viewer (read-only) role; FOUNDER and EDITOR have equal access. Deferred until approved.
3. The first real Phase 02 project will be created by the founder; its persistence is then visible in the app.
4. Supabase Free: no automatic backups (manual procedure §7), pauses after 7 days idle, 1 GB storage.
5. Auth Site URL is still `http://localhost:3000` (only matters for email links; set it when hosting, Phase 05).

## Phase 02: AI Creative Director (2026-12-01)

### Phase 01 verification first (on SUPPER-APP, read-only)
| Check | Result |
|---|---|
| Connection (URL + publishable key from `.env.local`) | ✅ reachable |
| Secret key (admin API) | ✅ accepted |
| HOMIES migrations on SUPPER-APP | ❌ **not applied**: `public` schema empty, no buckets, 0 users |
| Other applications/tables in exposed schemas | none found; nothing touched |
| Blocker | applying migrations needs DB access (CLI login + DB password, or SQL Editor). Not available to the agent. Steps: docs/SUPABASE_DEPLOYMENT.md |

Phase 01 functionality itself (auth, RLS, private storage, uploads, evaluations, golden references, rules,
settings) re-verified on the local stack: all Phase 01 tests pass unchanged.

### Delivered
- Additive migration `20261201090000_phase02_creative_director.sql` (+ idempotent seed `20261201090100`):
  10 new tables, all with RLS (members only, no DELETE, anon nothing), immutability triggers, budget and
  workflow SQL functions. Existing tables only gained 4 nullable `ProductLine` profile columns.
- Five-step UI in **Phát triển ý tưởng**; rule extraction under Bộ nhớ HOMIES; provider, budget, retrieval
  limits and product-line profiles in Cài đặt. Still exactly six navigation items.
- Retrieval (explainable, no vectors), knowledge preview with founder curation, immutable context snapshots.
- Providers: Mock, Manual (export/import), OpenAI and Gemini (official SDKs, configurable models, server-side keys).
- 3-concept competition, comparison, selection with reason, founder edits as new concepts, reject all.
- Versioned Master Design Brief with approval; combo/collection plans, one artwork plan per required design.
- Deterministic Prompt Factory: 4 targets × each artwork; copy; Markdown/JSON export.
- AI rule extraction → PROPOSED only, with guards against overgeneralisation and fabricated quotes.
- Budget control: estimate + explicit confirmation, server-side reservation, duplicate-request and budget
  blocking, actual cost from token usage, failed/blocked tracking.

### Verification (local Supabase stack, 2026-12-01)
| Check | Result |
|---|---|
| `pnpm lint` | ✅ 0 problems |
| `pnpm typecheck` | ✅ |
| `pnpm test` | ✅ 12 files, 165 tests (Phase 01: 97 + Phase 02: 68) |
| RLS mutation check (RLS off on `DesignProject`) | ✅ 2 security tests failed as expected, passed after restore |
| `pnpm build` | ✅ |
| `pnpm test:e2e` | ✅ 16 tests (incl. full combo-3 workflow and AI rule proposal → approval) |
| `pnpm supabase:check` (local) | ✅ all PASS incl. "Phase 02 migrations applied" |

### Real vs Mock vs Manual
- **Verified:** Mock provider (labelled), Manual import path, all storage/DB/RLS/budget logic.
- **Not verified (pending):** any real OpenAI or Gemini call. No API key or model is configured, and tests use
  simulated SDK clients only. Live AI integration is **pending**.
- Paid-provider behaviour (estimate, confirmation, budget block, timeout, invalid output) was verified with a
  fake paid provider (no network).

### Known limitations
1. SUPPER-APP has no HOMIES schema yet (see blocker). The app cannot be used against it until migrations run.
2. Token estimates before a call are approximations (chars/3 + image allowance); actual cost uses reported tokens × configured price.
3. Concept "distinctness" is a word-overlap heuristic that warns; it does not block.
4. Brief editing covers the main fields and per-artwork layout/message; other fields change via a new AI/manual brief.
5. The estimate shown for brief generation reuses the concept-step estimate (the server re-estimates and confirms before charging).
6. Product-line profiles are empty until the founder fills them in (the AI is told they are missing).
7. Earlier limitations remain (UI prototype not provided; HM-EXP-0001 image awaiting upload; upload size on serverless hosts).

### Phase 03 readiness
Ready to start on explicit approval once: SUPPER-APP migrations are applied and `pnpm supabase:check` passes,
and (for real generation) at least one provider is configured. `AiUsageLog` and the monthly budget are already
shared with image generation.

## Phase 01b: Supabase architecture update (2026-11-30)

### Decision
Data access moved from Prisma to the Supabase SDK so that RLS protects every query the app makes
and the app needs no database password (rationale: docs/ARCHITECTURE.md §1.1). Prisma files are
archived in `legacy/` (not deleted); the local Docker database `homies-db` is untouched.

### Delivered
- **Supabase clients:** `@supabase/supabase-js` 2.119 + `@supabase/ssr` 0.12; cookie-bound server
  client; `src/proxy.ts` session refresh + login redirect; `requireMember()` in every page/action.
- **Auth:** email/password login page (`/dang-nhap`), logout, no sign-up UI, public sign-up disabled
  (local config; hosted = dashboard setting, see setup guide), non-members refused.
- **SQL migrations** (`supabase/migrations/`):
  0 schema (identical to the Phase 01 SQL) · 1 security (AppMember allowlist, RLS on all 8 tables,
  history-protection triggers, atomic write functions, parameterised search, stats) ·
  2 storage (private buckets + policies + health function) · 3 idempotent seed.
- **Preserved:** six product lines, HM-EXP-0001 (founder 100/100 VERY_HIGH, verbatim comment,
  10 signals), the independent AI_HISTORICAL row (94/90/92), HM-GOLDEN-SEASONAL-001 (AWAITING_UPLOAD),
  default settings, all UI pages/components, validation, and behaviour of all earlier tests.
- **Storage:** private `homies-references` (originals byte-for-byte, ≤ 30 MB, PNG/JPEG/WebP) and
  `homies-previews` (Sharp WebP 640 px + 1600 px). Write-once (no update policy, upsert off);
  referenced files undeletable; signed URLs only; storage usage vs 1 GB shown on Tổng quan.
- **Checks:** `/api/health` (public booleans/counts); `pnpm supabase:check` (env, migrations,
  6 lines, RLS, private buckets, anon blocked, member exists, seed present; flags a secret key in a
  NEXT_PUBLIC variable; never prints values).
- **Admin scripts:** `supabase:add-member`, `legacy:migrate` (dry-run default, idempotent,
  checksum-verified, never overwrites).
- **Env:** `.env.example` rewritten; `.gitignore` covers `.env.local`, `.env.supabase-local`,
  Playwright auth state, Supabase temp files.
- **Docs:** new docs/SUPABASE_SETUP.md; CLAUDE.md, README, ARCHITECTURE, ROADMAP, SCOPE updated.

### Verification (2026-11-30, local Supabase stack via Docker)
| Check | Result |
|---|---|
| `pnpm lint` | ✅ 0 errors, 0 warnings |
| `pnpm typecheck` | ✅ pass |
| `pnpm test` (Vitest, local Supabase) | ✅ 9 files, 97 tests passed (incl. 19 RLS/storage security tests) |
| Security mutation check (RLS disabled on one table) | ✅ security suite failed as expected, then passed after restore |
| `pnpm build` with **no** Supabase env | ✅ builds; runtime shows "chưa được cấu hình", health 503 |
| `pnpm test:e2e` (production build, local Supabase) | ✅ 14 tests passed (incl. login, logout, non-member refusal) |
| All 4 migrations via `supabase db reset` | ✅ applied cleanly |
| `pnpm supabase:check` (local) | ✅ all pass except "member exists" before a member was added (expected) |
| `legacy:migrate` dry run on real `homies-db` | ✅ only seed data found; nothing duplicated |
| `legacy:migrate --apply` on fixture DB + re-run | ✅ image, evaluation, 3-version rule copied; re-run: nothing to migrate |

### NOT verified (requires the founder)
- **Live connection to the hosted Supabase project**: no credentials configured. Not claimed.
- Hosted dashboard settings (sign-up OFF, Site URL), applied by the founder per the setup guide.
- Hosted Supabase Storage behaviour beyond what the local stack reproduces.

### Known limitations
1. **Hosted sign-up setting is manual.** It cannot be set by a migration; the setup guide covers it.
   The AppMember allowlist still blocks data access if it is left on.
2. **Upload size on serverless hosts.** Uploads go through a server action (≤ 32 MB). Hosts with
   small request limits (e.g. Vercel ≈ 4.5 MB) would need direct-to-storage signed uploads. To be
   decided with the hosting choice (Phase 05). Local and Node-server hosting are unaffected.
3. **Supabase Free:** pauses after 7 days of inactivity; 1 GB storage; no automatic backups
   (manual procedure documented).
4. Orphaned storage objects are possible only if a rollback delete itself fails after a failed DB
   write (rare); they are unreferenced and harmless.
5. Earlier limitations still apply: UI prototype not provided; product-line Vietnamese names need
   confirmation; HM-EXP-0001 image awaiting upload; rubric versions deferred to Phase 02;
   reference metadata edits are not versioned.

## Phase 02 readiness
Not started. Recommended first: complete docs/SUPABASE_SETUP.md, upload the genuine
"Dê mang lộc về" image, and confirm `pnpm supabase:check` passes against the hosted project.
