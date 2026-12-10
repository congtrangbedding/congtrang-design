# HOMIES Smart Template V1.3 FINAL — Implementation Status

Phase 06 — Smart Template. Founder approval 2026-12-04: 7th nav item "Smart Template" (internal tabs), scope extended to
commercial image production in this app, start with **ST-A only**.

| Step | Content | Status |
|---|---|---|
| U00 | Audit & compatibility | ✅ COMPLETE (`ddade0d`) |
| **ST-A** | Foundation & data model (U01 + U03 data) | ✅ COMPLETE · migration applied to SUPPER-APP 2026-12-04 · code pushed after the migration |
| **ST-A.1** | Lean Premium UX refinement (two columns, mode at the top, grouping A / B, asset library, several sizes) + Material Library JSON import | ✅ COMPLETE · migrations applied to SUPPER-APP 2026-12-04 · pushed |
| **ST-A.2 FINAL** | Material Library V2.0: 24 content groups, two independent approvals, V1.0 / V2.0 import (3 modes), specifications | ✅ COMPLETE · migration applied to SUPPER-APP 2026-12-04 · pushed |
| **ST-A.3** | Commercial Image Packs V1.0 (layer C: concepts per material, 8 slots, bulk upload, QC, versions, approvals, resolver, two production modes) | ✅ DEPLOYED · migration `20261216090000` applied to SUPPER-APP 2026-12-08 · pushed · founder test 2026-12-09: upload / detection / 800 × 800 derivative / QC saved OK; **approval flow not yet accepted** (blocked by technical verification, by design) |
| **ST-B** | Smart Theme Sync (U02): Theme DNA versions, 7 presets, local palette, Manual AI JSON, readability, resolver by concept / shape, draft packs for preview only | ✅ DEPLOYED · migration `20261217090000` applied to SUPPER-APP 2026-12-09 (founder approval) · pushed · **V1.4: optional feature** |
| **V1.4 PT-01.2 Smart Partial Surface** | Cut / close-up photos: the side outside the photo reconstructed in perspective (3 measured sides + confirmed ratio + traced corners), visible mask vs full geometry, statuses DETECTED / PARTIAL / NEEDS_REVIEW / FAILED, one-time admin choice when not unique | ✅ DEPLOYED technically (2026-12-10, no migration) · ⏳ founder acceptance on production (F01 perspective choice, commercial quality) |
| **V1.4 PT-01.2 refinement** | Auto Corner Refinement (traced printed-surface outline per rounded corner, separate from the 4 perspective points) + Smart Auto Fit (EXACT / EXTEND background / NONE with reasons, verified-size ratio check, other compatible templates; production step without choices) | ✅ DEPLOYED technically (2026-12-10, no migration) · ⏳ commercial quality NOT yet accepted by the founder |
| **V1.4 PT-01.2** | Smart Auto Surface Detection in the Template Editor (local CV, no AI): rim / 4 corners / corner radius / mask / protected rim / confidence; manual tools moved to "Thiết lập nâng cao" | ✅ COMPLETE locally · no migration · not pushed |
| **V1.4 PT-01.1** | Artwork Upload UX (reusable component, Kho Artwork picker, automatic size / ratio, STRICT template compatibility) | ✅ COMPLETE locally · no migration · not pushed |
| **V1.4 PT-01** | Artwork Transfer Edition — Template Editor MVP (see `V1.4_ARTWORK_TRANSFER_PLAN.md`) | ✅ DEPLOYED · migration `20261218090000` applied to SUPPER-APP 2026-12-09 · pushed · ⏳ founder visual acceptance on F06 / F01 |
| ST-C | Renderer, 9 + 6 templates, M08 (U06 + U10 core) | POSTPONED (V1.4) |
| ST-D | Production workspace, editor, autosave (U07 + U09) | NOT_STARTED |
| ST-E | QC, approval invalidation, export ZIP (U08 + U10) + backlog from ST-A.3 | MOVED into V1.4 PT-04 |
| ST-F | Pattern Sync / Material Transfer, Style Learning (U04 + U05) | NOT_STARTED |
| ST-G | Final testing & release (U11) | NOT_STARTED |

## ST-A — what exists (verified)

| Feature | Status | Where |
|---|---|---|
| Sidebar item "Smart Template" + 6 internal tabs (4 planned tabs say "Chưa triển khai") | COMPLETE | `components/sidebar.tsx`, `components/commercial/smart-template-tabs.tsx`, `app/(studio)/smart-template/layout.tsx` |
| Commercial projects: list, create (Commercial Mode default), open, edit info (collection, input mode, theme preset / custom, materials, shape, confirmed size, size note, status), stale-revision refusal | COMPLETE | `modules/commercial/projects.ts`, `smart-template/page.tsx`, `du-an/[id]/page.tsx` |
| Visual sources: 7 source types; multi-upload + drag & drop (one request per file, real progress, per-file errors); duplicate refused; originals byte-identical + WebP previews in private bucket | COMPLETE | `components/commercial/source-workspace.tsx` |
| Designs vs images: group selected images into a design, sample code (suggested M01…) / name, move image between designs, representative (auto first, user choice), reorder, archive design (images ungrouped, kept) | COMPLETE | `grouping.ts` (pure), DB triggers |
| Replace image without losing history (new row, old superseded); remove = archive; nothing deletable | COMPLETE | `replace_source_asset()` |
| Optional approved Master Artwork (Artwork Mode): re-uses the approved file (same bucket / key / checksum), no copy, no new artwork row | COMPLETE | `linkMasterArtwork` |
| Material library foundation: BALI "Nỉ", CUU "Lông / Cừu", SILICON "Cao su" (identity only); profile texts, verified sizes, supported shapes; images by 9 categories (pending → founder approval); sales copy / technical claims (draft → founder approval, text immutable); profile approval (edit → back to DRAFT); history; missing-data warnings; no fallback between materials | COMPLETE | `modules/commercial/materials.ts`, `chat-lieu/*`, `components/commercial/material-editor.tsx` |
| Select existing asset library (reuse a source across projects) | NOT_IMPLEMENTED | planned with ST-C/ST-D (Kho ảnh thương mại) |
| Optional crop / background processing for commercial sources | NOT_IMPLEMENTED | optional, later step |
| Autosave | NOT_IMPLEMENTED | ST-D (the `revision` column is ready) |
| Approved commercial style selection | NOT_IMPLEMENTED | ST-F |

No AI call exists in ST-A. No image is sent to any external service.

## Files (ST-A)

- New: `supabase/migrations/20261212090000_v140_smart_template_foundation.sql`; `src/modules/commercial/{constants,grouping,projects,materials}.ts`;
  `src/app/(studio)/smart-template/{layout,loading,page,actions}.tsx|ts`, `du-an/[id]/page.tsx`, `chat-lieu/page.tsx`,
  `chat-lieu/[code]/page.tsx`, `bo-suu-tap|hoc-phong-cach|master-template|kho-anh/page.tsx`;
  `src/components/commercial/{smart-template-tabs,project-info-form,source-workspace,material-editor}.tsx`;
  tests `tests/unit/smart-template-a.test.ts`, `tests/integration/smart-template-a.test.ts`, `tests/e2e/smart-template-a.spec.ts`.
- Changed: `src/components/sidebar.tsx` (7th item), `src/lib/storage/{keys,supabase}.ts` (key kinds, `commercialStorage`),
  `src/lib/supabase/database.types.ts` (regenerated, additions only), `src/app/api/health/route.ts` + `scripts/check-supabase.ts`
  (`smartTemplateA`, bucket `homies-commercial`), `tests/helpers/supabase-test.ts` (truncate / reseed / bucket),
  `tests/integration/seed.test.ts` (bucket list), `tests/e2e/{app,lean,v120}.spec.ts` (7 nav items),
  `CLAUDE.md`, `docs/UI_STANDARD.md`, `docs/ARCHITECTURE.md`, `docs/PHASE_STATUS.md`.

## Database (migration `20261212090000_v140_smart_template_foundation.sql`)

Additive only: 7 new tables, 1 new private bucket, new trigger / write functions, `app_health()` re-created with one
extra key (`smartTemplateA`) and the new bucket in its list. **No existing table, column, row, policy or bucket is changed.**

| Table | Key columns | Relations |
|---|---|---|
| `CommercialProject` | collectionName, inputMode (COMMERCIAL default / ARTWORK), theme, materialCodes[] ⊂ BALI/CUU/SILICON, productShape, widthCm / heightCm (user-confirmed, nullable), sizeNote, status (DRAFT / IN_PRODUCTION / COMPLETED / ARCHIVED), revision, createdBy | — |
| `ProductDesign` | projectId, sampleCode (unique per project, case-insensitive, among active), sampleName, displayOrder, representativeAssetId, masterArtworkId (nullable), archivedAt | → CommercialProject, → SourceAsset, → MasterArtwork |
| `SourceAsset` | projectId, designId (nullable), sourceType (7 types), storageBucket (homies-commercial / homies-candidates), storageKey, previewKey, thumbKey, originalFilename, mimeType, width, height, fileSizeBytes, sha256 (unique per project), materialCode, masterArtworkId (nullable, only for ORIGINAL_ARTWORK), displayOrder, approvalStatus, replacesAssetId, supersededAt, archivedAt | → CommercialProject, → ProductDesign, → MasterArtwork, → SourceAsset |
| `MaterialProfile` | code (PK: BALI / CUU / SILICON), displayName, description, surface / edge / backing descriptions, careInstructions, availableSizes (json array), supportedShapes[], approvalStatus, approvedBy / At, revision | seeded with 3 identity rows (names only) |
| `MaterialProfileEvent` | materialCode, action (EDITED / APPROVED), revision, snapshot | → MaterialProfile (immutable log) |
| `MaterialImage` | materialCode, category (9), label, storage + file fields, sha256 (unique per material), approvalStatus (PENDING / APPROVED / REJECTED), reviewedBy / At, archivedAt | → MaterialProfile |
| `MaterialClaim` | materialCode, kind (HEADLINE / SELLING_POINT / TECHNICAL_CLAIM), text (immutable), status (DRAFT / APPROVED / ARCHIVED), approvedBy / At | → MaterialProfile |

- **RLS** (all 7 tables): members read (`is_app_member`); FOUNDER / EDITOR write (`is_app_writer`); `MaterialProfile` has no
  INSERT; no DELETE / TRUNCATE grant on any table; anon has nothing. Founder-only approvals enforced in triggers
  (`is_app_founder`). Triggers: file fields immutable, design / project consistency, representative consistency,
  approved-Master-Artwork + file-match check, edit → DRAFT, history log.
- **Write functions** (SECURITY INVOKER, not executable by anon): `replace_source_asset`, `archive_product_design`,
  `reorder_product_designs`.
- **Storage**: bucket `homies-commercial` (private, 30 MB, PNG / JPEG / WebP); members read; writers upload; writers may
  delete only objects no `SourceAsset` / `MaterialImage` row references (upload rollback). No UPDATE policy (no overwrite).

## Test results (ST-A, 2026-12-04, LOCAL stack)

| Command | Result |
|---|---|
| `pnpm lint` | ✅ 0 errors, 0 warnings |
| `pnpm typecheck` | ✅ |
| `pnpm test` (unit + integration) | ✅ 41 files, 511 / 511 (baseline 492 + 19 new: 9 unit, 10 integration) |
| `pnpm test:e2e` | ✅ 48 / 48 (baseline 47 + 1 new ST-A scenario; `app`, `lean`, `v120` specs updated for 7 nav items) |
| `pnpm build` | ✅ (part of `pnpm test:e2e`, production build) |

## Cloud migration — APPLIED 2026-12-04 (founder approval: "đồng ý đẩy migration ST-A lên SUPPER-APP và push")

Result: backup `backups/cloud-2026-12-04T08-47-09` (45 tables, 21 storage files) → `migration list` showed only
`20261212090000` pending → dry-run → applied → `pnpm supabase:check` all PASS (incl. ST-A, bucket `homies-commercial`
private) → read-only SQL: 3 material rows (names only, DRAFT), RLS on all 7 tables, 0 rows in the new tables, existing
counts identical to the backup (ReferenceArtwork 6, ExpertEvaluation 5, ReferenceArtworkAnalysis 5,
ReferenceNormalization 1, DesignProject 5, MasterArtwork 0) → cloud smoke 39/39 with cleanup verified.

Procedure used:

1. Backup (read-only, outside Supabase): `pnpm backup:cloud` and `supabase db dump --remote` (docs/SUPABASE_DEPLOYMENT.md §7).
2. Preview: `pnpm exec supabase migration list --remote` (expect only `20261212090000` pending) →
   `pnpm exec supabase db push --remote --dry-run`.
3. Apply: `pnpm exec supabase db push --remote` (only `20261212090000`).
4. Verify: `pnpm supabase:check` (new line "Phase 06 ST-A … applied", bucket `homies-commercial` private),
   `/api/health` → `smartTemplateA: ok`, `pnpm build && pnpm supabase:smoke-cloud --confirm-cloud`.
   Read-only SQL (`--read-only`):
   ```sql
   SELECT code, "displayName", "approvalStatus" FROM "MaterialProfile" ORDER BY code;          -- 3 rows, DRAFT
   SELECT relname, relrowsecurity FROM pg_class WHERE relname IN ('CommercialProject','ProductDesign','SourceAsset',
     'MaterialProfile','MaterialProfileEvent','MaterialImage','MaterialClaim');                  -- all true
   SELECT id, public FROM storage.buckets WHERE id = 'homies-commercial';                       -- public = false
   SELECT (SELECT count(*) FROM "ReferenceArtwork"), (SELECT count(*) FROM "MasterArtwork");     -- unchanged vs backup
   ```
5. Deploy order: **migration first, then push the code** (the new pages and `/api/health` need the new schema; pushing
   code first would make `/api/health` report `degraded`).

Expected impact on existing data: none (new tables only; `app_health()` replaced with a superset). Rollback
considerations: no automatic down-migration; if needed, the new objects can be dropped manually **only while empty**
(`DROP TABLE` of the 7 new tables in dependency order, drop the 3 functions / 9 trigger functions, delete the empty
bucket, re-create the V1.3.5 `app_health()`). Never drop them once founder data exists — restore from the backup instead.

## Known limitations (ST-A)

- No commercial images are rendered yet (templates, M08, export are ST-C / ST-E). Planned tabs say so.
- Asset library across projects, optional crop / background processing: not yet.
- No autosave yet (explicit "Lưu" buttons; stale revision refused with a reload message).
- Upload is sequential (one file per request) to stay under the 32 MB server-action limit and report real progress.
- The founder still needs to load real material photographs and verified content; nothing is pre-filled.

## ST-A.1 — Lean Premium UX refinement (2026-12-04)

| Requirement | Status |
|---|---|
| Two columns on desktop (≈ 65 / 35), one column on small screens | COMPLETE (E2E measures 0.6–0.7 and stacking at 800 px) |
| Image-source mode at the top; Commercial default for new projects; saved projects keep their mode; Master Artwork collapsed in Commercial Mode, full block in Artwork Mode | COMPLETE |
| Drag & drop, thumbnails, upload, **pick from existing library** (same stored file, no copy), rename, representative, reorder, unlink without deleting the original | COMPLETE |
| Grouping A (each image = one design) and B (several images = one design); no automatic same-design detection | COMPLETE |
| Product info in the right column (name, theme, custom theme, Bali / Cừu / Silicon checkboxes, shape, sizes, note) | COMPLETE |
| Several sizes; approved Material Library sizes first; custom rectangle / square / round (diameter); remove; nothing generated without approved data | COMPLETE (needs migration below) |
| Theme Sync, 9 + 6 templates, Pattern Sync, QC, ZIP | shown as "Chưa triển khai" (unchanged) |

Files: `src/components/commercial/{source-workspace,project-info-form,size-picker}.tsx`, `src/app/(studio)/smart-template/du-an/[id]/page.tsx`,
`src/app/(studio)/smart-template/{page,actions}.ts(x)`, `src/modules/commercial/{constants,projects}.ts`, health route + check script,
tests (unit / integration / E2E `smart-template-a`), `database.types.ts` (regenerated: `sizes` only).

### Migration `20261213090000_v141_project_sizes.sql` — approval package (NOT applied to SUPPER-APP)

- New column: `CommercialProject.sizes JSONB NOT NULL DEFAULT '[]'`, CHECK array with ≤ 40 items. Item:
  `{ label, shape: RECTANGLE | SQUARE | ROUND, widthCm, heightCm, diameterCm, source: MATERIAL_LIBRARY | CUSTOM, materialCode }`
  (validated by Zod in the app). No new table, relation, RLS policy or storage policy (existing `CommercialProject`
  policies apply). `app_health()` re-created with one extra key `smartTemplateA1`.
- Impact: existing rows get `[]`; `widthCm` / `heightCm` values are not modified (the UI shows an old single size as
  one custom size; on the next save they mirror the first selected size).
- Backup: `pnpm backup:cloud`. Apply: `migration list --remote` (only `20261213090000` pending) → `db push --remote --dry-run`
  → `db push --remote`. Verify: `pnpm supabase:check` (line "Phase 06 ST-A.1 …"), `/api/health` `smartTemplateA1: ok`,
  read-only `SELECT count(*), count(*) FILTER (WHERE sizes = '[]') FROM "CommercialProject";` (all `[]`), smoke 39/39.
- Order: migration first, then push the code (the page reads `sizes`; `/api/health` checks `smartTemplateA1`).
- Rollback: `ALTER TABLE "CommercialProject" DROP COLUMN "sizes"` + re-create the ST-A `app_health()` — only if no size
  was saved yet; otherwise restore from the backup.

### Material Library JSON import (ST-A.1, founder request 2026-12-04)

- "Thư viện chất liệu" → "Nhập nội dung từ JSON": paste or load a file → "Kiểm tra & xem trước" (errors listed, nothing
  written) → per-material preview (old → new text, new headlines with their section, warnings) → "Nhập … (Nháp)".
- Mapping: `surface / edge / backing / cleaning .description` → surface / edge / backing description, care instructions;
  `features.description` → general description; `tagline` + every `headline` → HEADLINE claims with `section`
  (TAGLINE, SURFACE→M03, EDGE→M04, BACKING→M05, FEATURES→D02, CLEANING→M06).
- Rules: always DRAFT (an `approvalStatus` in the file is ignored); the server recomputes the plan when applying (never
  trusts the browser's preview); absent fields keep existing content; identical texts / live headlines skipped
  (idempotent); sizes, shapes, names, images never touched; technical-promise wording (chống trượt, chống thấm, giặt máy,
  kháng khuẩn…) is flagged; approval stays founder-only.
- The founder file "HOMIES MATERIAL LIBRARY 1.0" is stored as `tests/fixtures/material-library-v1.json` and imports
  15 texts + 18 headlines with no technical-promise warning. **It has NOT been imported into SUPPER-APP** — the founder
  imports it on production after the migrations below (then reviews and approves).

### Migration `20261214090000_v142_material_claim_section.sql` — approval package (NOT applied to SUPPER-APP)

- New column `MaterialClaim.section TEXT NULL` (CHECK: TAGLINE / SURFACE / EDGE / BACKING / FEATURES / CLEANING) + index.
  Existing claims stay `NULL` (= general). Immutable like the text (existing guard trigger). No new policy.
- `app_health()` re-created: `smartTemplateA1` now requires both `CommercialProject.sizes` and `MaterialClaim.section`.
- Apply together with `20261213090000` (same procedure: backup → list → dry-run → push → check / health / smoke →
  then push the code). Rollback: `DROP INDEX "MaterialClaim_section_idx"; ALTER TABLE "MaterialClaim" DROP COLUMN "section"`
  only while no sectioned claim exists; otherwise restore from the backup.

### Verification (ST-A.1 incl. JSON import, LOCAL, 2026-12-04)

lint ✅ · typecheck ✅ · Vitest 524 / 524 (42 files) · Playwright 48 / 48 (production build) ✅.

## ST-A.2 FINAL — HOMIES MATERIAL LIBRARY V2.0 (2026-12-04)

Founder statement: all 24 commercial content groups of `HOMIES_MATERIAL_LIBRARY_V2.0_FINAL.json` are approved
(wording only; no change requested). Stored byte-identical as `tests/fixtures/material-library-v2.0-final.json`.

### 1. Schema comparison

| V2.0 file | App before ST-A.2 | Decision |
|---|---|---|
| 8 groups × 4 texts (headline, emphasis, short, detailed) + requiredImage, patternSync, verificationRequired | `MaterialClaim` = one text + one status; `section` CHECK had 6 V1 values (no ABSORPTION, BACKING_GRIP, THICKNESS_CONSTRUCTION, DIMENSIONS, FEATURES_USAGE, CLEANING_CARE) | Not representable without merging fields / states → new table `MaterialContentSection` (one row per material × group, 24 seeded) |
| `contentApproval` APPROVED and `technicalVerification` PENDING, separate | one approval state per claim / profile | two independent columns + founder-only DB guards; any wording change resets both |
| `technicalSpecifications` / `verifiedFeatures` (all `null`) | `MaterialProfile.availableSizes` only (verified sizes) | new `MaterialSpecification` (row only when a value exists; PENDING → VERIFIED by the founder; never overwritten by an import once VERIFIED); `availableSizes` of the profile never touched |
| `productionStatus`, `importPolicy` | — | not stored: readiness is computed (content ∧ image ∧ technical); the import policy is enforced in code |
| V1.0 file | `MaterialProfile` texts + sectioned `MaterialClaim` | adapter: surface→F01, backing→F03, edge→F04, features→F07, cleaning→F08 (headline + short description); tagline kept as a `MaterialClaim` TAGLINE; legacy profile texts kept (collapsed "Mô tả cũ (V1.0)") |

`MaterialClaim` + `section` are still used for V1.0 taglines and existing claims (nothing removed). **No converted JSON
is needed**: the app reads V2.0 FINAL directly through the adapter (and V1.0 through its own adapter).

### 2. The 24 groups received (wording verbatim from the file)

| Material | Code · legacy | Group | Headline | Emphasis | Pattern Sync | Verification required |
|---|---|---|---|---|---|---|
| BALI | F01 · B01 | SURFACE | CHẤT LIỆU NỈ BALI | MỊN MÀNG, SẮC NÉT | ALLOWED | surfaceComposition, surfaceAppearance |
| BALI | F02 · B02 | ABSORPTION | KHẢ NĂNG THẤM HÚT | THẤM HÚT NƯỚC | CONDITIONAL | waterAbsorption |
| BALI | F03 · B03 | BACKING_GRIP | MẶT ĐẾ HẠT CAO SU | TĂNG ĐỘ BÁM SÀN | DISABLED | backingConstruction, slipResistance |
| BALI | F04 · B04 | EDGE | ĐƯỜNG VIỀN MAY | CHẮC CHẮN, TỈ MỈ | ALLOWED | edgeConstruction, edgeDurability |
| BALI | F05 · B05 | THICKNESS_CONSTRUCTION | KẾT CẤU THẢM BALI | GỌN NHẸ, LINH HOẠT | DISABLED | construction, thicknessMm |
| BALI | F06 · B06 | DIMENSIONS | KÍCH THƯỚC SẢN PHẨM | ĐA DẠNG LỰA CHỌN | DISABLED | availableSizes |
| BALI | F07 · B07 | FEATURES_USAGE | TIỆN ÍCH HẰNG NGÀY | ĐA DỤNG CHO MỌI GÓC NHÀ | DISABLED | intendedUses |
| BALI | F08 · B08 | CLEANING_CARE | VỆ SINH VÀ BẢO QUẢN | ĐƠN GIẢN, THUẬN TIỆN | CONDITIONAL | careInstructions |
| CUU | F01 · C01 | SURFACE | CHẤT LIỆU LÔNG CỪU | MỀM MẠI, ÊM ÁI | ALLOWED | surfaceComposition, surfaceAppearance |
| CUU | F02 · C02 | ABSORPTION | KHẢ NĂNG THẤM HÚT | THẤM HÚT, ÊM CHÂN | CONDITIONAL | waterAbsorption |
| CUU | F03 · C03 | BACKING_GRIP | KẾT CẤU MẶT ĐẾ | HỖ TRỢ BÁM SÀN | DISABLED | backingConstruction, slipResistance |
| CUU | F04 · C04 | EDGE | ĐƯỜNG VIỀN MAY | HOÀN THIỆN TỈ MỈ | ALLOWED | edgeConstruction, edgeDurability |
| CUU | F05 · C05 | THICKNESS_CONSTRUCTION | KẾT CẤU LỚP LÔNG | ÊM ÁI KHI TIẾP XÚC | DISABLED | construction, thicknessMm |
| CUU | F06 · C06 | DIMENSIONS | KÍCH THƯỚC SẢN PHẨM | PHÙ HỢP TỪNG KHÔNG GIAN | DISABLED | availableSizes |
| CUU | F07 · C07 | FEATURES_USAGE | TRẢI NGHIỆM SỬ DỤNG | NÂNG NIU ĐÔI CHÂN | DISABLED | intendedUses |
| CUU | F08 · C08 | CLEANING_CARE | VỆ SINH VÀ BẢO QUẢN | GIỮ LỚP LÔNG MỀM MẠI | CONDITIONAL | careInstructions |
| SILICON | F01 · S01 | SURFACE | CHẤT LIỆU SILICON | BỀ MẶT MỊN MÀNG | ALLOWED | surfaceComposition, surfaceAppearance |
| SILICON | F02 · S02 | ABSORPTION | KHẢ NĂNG THẤM HÚT | HỖ TRỢ LAU KHÔ CHÂN | CONDITIONAL | waterAbsorption |
| SILICON | F03 · S03 | BACKING_GRIP | MẶT ĐẾ CAO SU | TĂNG ĐỘ BÁM SÀN | DISABLED | backingConstruction, slipResistance |
| SILICON | F04 · S04 | EDGE | THIẾT KẾ MÉP THẢM | MỎNG GỌN, LIỀN MẠCH | ALLOWED | edgeConstruction, edgeDurability |
| SILICON | F05 · S05 | THICKNESS_CONSTRUCTION | KẾT CẤU CAO SU | MỎNG GỌN, LINH HOẠT | DISABLED | construction, thicknessMm |
| SILICON | F06 · S06 | DIMENSIONS | KÍCH THƯỚC SẢN PHẨM | LINH HOẠT LỰA CHỌN | DISABLED | availableSizes |
| SILICON | F07 · S07 | FEATURES_USAGE | TIỆN ÍCH HẰNG NGÀY | TINH GỌN VÀ TIỆN DỤNG | DISABLED | intendedUses |
| SILICON | F08 · S08 | CLEANING_CARE | VỆ SINH VÀ BẢO QUẢN | LAU CHÙI THUẬN TIỆN | CONDITIONAL | careInstructions |

All 24: contentApproval APPROVED (file, 2026-12-04) · technicalVerification PENDING · technical values all `null` (42 = unknown, not stored).

### 3. Import (Thư viện chất liệu → "Nhập nội dung từ JSON (V1.0 / V2.0)")

- Modes: **Chỉ bổ sung nội dung còn thiếu** (default; approved groups untouched) · **Cập nhật đầu mục được chọn** (tick
  groups in the preview) · **Thay thế nội dung thương mại của chất liệu được chọn** (tick materials + confirmation box).
- Preview shows, per group, action and old → new text; nothing is written before "Xác nhận nhập". The server recomputes
  the plan on confirmation. Same file twice = "Không có gì mới để nhập" (no duplicates).
- "Ghi nhận duyệt câu chữ theo tệp" (founder only, explicit tick): records `contentApproval = APPROVED` with source
  IMPORT_FILE and reference "HOMIES MATERIAL LIBRARY 2.0 · duyệt 2026-12-04", only for groups whose stored wording is
  exactly the file's. An editor's import is always DRAFT. Technical verification is never set by an import.
- Never touched: material images, verified sizes / shapes, profile names / approval, VERIFIED specifications.
  History: `MaterialContentEvent` (before / after) for every change.

### 4. Statuses on each card (never merged)

Câu chữ (DRAFT / APPROVED) · Ảnh (MISSING / PENDING / APPROVED / REJECTED) · Thông số (PENDING / VERIFIED / REJECTED) ·
Sẵn sàng sản xuất = all three OK (`sectionStatus().ready`). ST-E export must only use `ready` groups, so wording with an
unverified technical claim can never be exported. 9 + 6 mapping: F01→M03/M09/D02, F02→D02, F03→M05/D03, F04→M04/D03,
F05→D02/D03, F06→M07/D04, F07→D05, F08→M06/D06 (M01, M02, M08, D01 use project content).

### 5. Migrations (ST-A.1 / ST-A.2, applied to SUPPER-APP after founder approval)

| File | Change |
|---|---|
| `20261213090000_v141_project_sizes.sql` | `CommercialProject.sizes` (ST-A.1) |
| `20261214090000_v142_material_claim_section.sql` | `MaterialClaim.section` (ST-A.1 V1.0 import / taglines) |
| `20261215090000_v143_material_content_sections.sql` | `MaterialContentSection` (24 rows, names only), `MaterialSpecification`, `MaterialContentEvent`, guards, `import_material_section()`, RLS (member read; writer update / insert spec; no delete), `app_health.smartTemplateA2` |

Impact: additive only; no existing row changed. Rollback (only while the new tables are empty of founder content):
drop the 3 new tables / functions and re-create the previous `app_health()`; otherwise restore from the backup.

### 6. Production import guide (after the migrations are approved, applied and the code is deployed)

1. Smart Template → Thư viện chất liệu → "Nhập nội dung từ JSON (V1.0 / V2.0)" → chọn tệp `HOMIES_MATERIAL_LIBRARY_V2.0_FINAL.json`.
2. Keep "Chỉ bổ sung nội dung còn thiếu"; tick "Ghi nhận duyệt câu chữ theo tệp" (founder account).
3. "Kiểm tra & xem trước": expect "24 nhóm thay đổi · 24 ghi nhận duyệt câu chữ · … 42 chưa có dữ liệu (giữ nguyên)".
4. "Xác nhận nhập 24 mục". Each material card then shows "Câu chữ đã duyệt 8/8 · Thông số đã xác minh 0/8".
5. Later, per group: upload / choose the required photo and approve it; verify technical claims with a written reason.

### Cloud application — 2026-12-04 (founder approval: "đồng ý đẩy 3 migration ST-A.1 / ST-A.2 lên SUPPER-APP và push")

- The backup script did not include the new private bucket `homies-commercial` (founder data already present: 3 projects,
  9 source images, 2 material images). Fixed first: `scripts/backup-cloud.ts` and `scripts/smoke-cloud.ts` now cover all
  four buckets. Backup `backups/cloud-2026-12-04T11-10-16`: 52 tables + 57 files (33 in homies-commercial).
- `migration list` → exactly `20261213090000`, `20261214090000`, `20261215090000` pending → dry-run → applied.
- `pnpm supabase:check`: all PASS (ST-A, ST-A.1, ST-A.2, four private buckets).
- Read-only SQL: 24 groups (names only, none with content / approval / verification), 0 specifications, 0 events, RLS on;
  `CommercialProject.sizes` = `[]` for 3 / 3; existing counts identical to the backup (CommercialProject 3, SourceAsset 9,
  MaterialImage 2, MaterialProfileEvent 6, ReferenceArtwork 6, ExpertEvaluation 5, ReferenceArtworkAnalysis 5,
  ReferenceNormalization 1, DesignProject 5, homies-commercial objects 33); BALI / CUU profiles still APPROVED.
- Cloud smoke 39 / 39 with cleanup verified (now including homies-commercial).
- The V2.0 FINAL content is NOT imported automatically: the founder imports it on production (guide in §6 above).

## HOTFIX ST-A.2 — Material Library V2.0 JSON import preview (2026-12-08)

### Production report
Founder: after importing `HOMIES_MATERIAL_LIBRARY_V2.0_FINAL.json` (FILL_MISSING and UPDATE_SELECTED 24 / 24, "Ghi nhận
duyệt câu chữ" ticked) the preview said "0 nhóm thay đổi · 0 trường · 0 ghi nhận duyệt · 24 không đổi · 0 giữ bản đã
duyệt", while the library had shown "Câu chữ đã duyệt 0/8" before importing.

### Investigation (SUPPER-APP read-only + local reproduction with the founder's file)
- The file used (repository root and Downloads copy) is byte-identical to the fixture: SHA-256
  `32fa956d16da4022a6b33c6003607e74569217fbbd71749f166fc1572f1a031f`.
- SUPPER-APP state: all 24 groups hold the complete wording of the file (headline, emphasis, short / detailed
  description, required image, Pattern Sync, verification list, legacy code), `contentApproval = APPROVED` with source
  IMPORT_FILE and reference "HOMIES MATERIAL LIBRARY 2.0 · duyệt 2026-12-04", approved 2026-12-08 04:02 UTC;
  `technicalVerification = PENDING` for all 24; history: 24 EDITED + 24 CONTENT_APPROVED at 04:02 UTC (one import).
  The only AppMember is FOUNDER; migrations `20261213…`–`20261215…` applied; RLS on.
- So the import itself succeeded once. Every later preview was **correct in data but unexplained**: an identical, already
  approved group was reported as generic "Không đổi"; "0 ghi nhận duyệt" looked like a failure although approval had
  already been recorded; re-checking also cleared the success message. There was no data loss, no duplicate.

### Root cause
Preview Diff Engine (`planMaterialImport`) collapsed four different situations into one action `NONE` with no reason:
identical + already approved, identical + not approved (approval blocked by the tick / role), different + kept by
FILL_MISSING, and a group without file content. The summary had no view of what the library already contains, and the
panel reset the success message on every re-check.

### Fix (no migration, no data change)
- `src/modules/commercial/material-import.ts`: actions `MATCH_APPROVED`, `MATCH_DRAFT`, `DIFFERENT_KEPT`, `NONE`
  (= nothing in the file), each with a Vietnamese `reason`; `approvalNote` = exact reason the content approval cannot be
  recorded (file not approved, not a founder, box not ticked, stored wording would differ in fields X, missing
  headline / short description); `differences` = stored vs file per field; `current` = groups with content / approved /
  matching the file (judged on the wording, never on the mere existence of F01–F08 rows); summary counts per action.
- `src/app/(studio)/smart-template/actions.ts`, `src/modules/commercial/materials.ts`: pass `canApprove` (FOUNDER).
- `src/components/commercial/material-import-panel.tsx`: current-library banner, "all groups already identical and
  approved" notice, reason + approval note + differences per row, "Chọn tất cả 24 / Bỏ chọn tất cả / Chọn tất cả
  <chất liệu> (8)", selected count, success message kept when re-checking.
- Unchanged: parser, adapter, approval logic, transaction, RLS, guards.

### Preview before → after (production state, same file)
- Before: "0 nhóm thay đổi (0 trường) · 0 ghi nhận duyệt câu chữ · 24 không đổi · 0 giữ bản đã duyệt" — no reason.
- After: "Thư viện hiện tại: 24/24 nhóm có nội dung · 24/24 đã duyệt câu chữ · 24/24 trùng khớp tệp" + notice "Tất cả 24
  nhóm … đã được duyệt câu chữ. Không cần nhập lại." + per group "Đã trùng khớp · đã duyệt — … (ghi nhận theo tệp
  “HOMIES MATERIAL LIBRARY 2.0 · duyệt 2026-12-04” ngày 2026-12-08)".

### Tests
`tests/integration/material-import-hotfix.test.ts` (founder file, SHA-256 checked): empty library · library with other
wording · identical but not approved · different from approved · re-import · 24 / 24 selected · images, sizes and
verified specifications preserved; E2E re-import / selection tools. Production needs **no migration**: deploy the code
only (after approval).

## ST-A.3 — Commercial Image Packs V1.0 (2026-12-08)

### Checked first
Production baseline accepted by the founder (24 / 24 groups, content approved, technical pending, real-photo and
specification management present). Local schema had no table for finished commercial images: `MaterialImage` is the
real-photo reference layer (B, used for verification) and must stay separate; `MaterialContentSection` is the wording
layer (A). So one additive migration was needed for layer C.

### Material Library architecture
- **A — Material Content**: `MaterialContentSection` (unchanged). Slots reference it by code F01–F08 (no copy).
- **B — Real Material Reference**: `MaterialImage` (unchanged; "Ảnh thực tế" tab).
- **C — Commercial Image Packs** (new): may contain AI-made images; never verifies functions.

### Data (migration `20261216090000_v144_commercial_image_packs.sql`, applied to SUPPER-APP 2026-12-08: backup `backups/cloud-2026-12-08T08-46-28` → dry run listed only this file → push → `supabase:check` all PASS → read-only check 24/24 groups approved, 0 verified, 5 new tables with RLS and empty → `smoke-cloud` 39/39, cloud data identical)
| Table | Purpose |
|---|---|
| `CommercialImagePack` | concept per material (NEUTRAL / CHRISTMAS / TET / CUSTOM + name), cover image, default (≤ 1 per material), ACTIVE / ARCHIVED, compatibility (shapes), revision (autosave) |
| `CommercialImagePackVersion` | v1, v2… DRAFT → APPROVED (founder; 8 approved images + approved own wording) → SUPERSEDED; ≤ 1 draft per pack; approved versions immutable |
| `CommercialImagePackImage` | original (byte-for-byte) + previews + 800 × 800 PNG derivative for square originals of another size; automatic QC; manual QC (8 criteria); approval (founder, only after a complete manual QC and no automatic FAIL; locked once in an approved version) |
| `CommercialImagePackSlot` | F01–F08 of a version → image; optional own wording (DRAFT until the founder approves it) |
| `CommercialProjectImagePack` | the approved pack version a project confirmed per material + production mode (DIRECT_REUSE / SMART_PATTERN_SYNC = request recorded, NOT_STARTED) |
Functions: `create_commercial_image_pack`, `new_commercial_pack_version`, `duplicate_commercial_image_pack` (same files,
new rows, review again), `set_default_commercial_image_pack`. RLS on all 5 (member read, writer write, no DELETE, anon
nothing). Storage: existing private bucket `homies-commercial` (`packs/…` keys); its delete policy now also protects
pack files. `app_health.smartTemplateA3`.

### UI
Smart Template → Thư viện chất liệu → material → tabs **Nội dung · Ảnh thực tế · Bộ ảnh thương mại · Hồ sơ**.
Bộ ảnh thương mại: concept cards (cover, name, version status, x/8 uploaded · x/8 approved) + create form; workspace
with autosaved name / custom theme / compatible shapes ("Đang lưu… / Đã lưu / Lỗi lưu"), versions, default, duplicate,
archive; six separate statuses (uploaded, images approved, wording approved, functions verified, pack approval,
publishable); bulk upload (≤ 8, drag & drop, name detection F/B/C/S01–08, unknown names unassigned → choose or drag onto
a slot, duplicate / wrong prefix / replacement need confirmation, preview, one request per file, real progress, retry
failed file); 4 × 2 grid (lightbox with original / 800 × 800 links, semantic expectation per slot, automatic QC
details, manual QC checklist, replace, cover, approve / reject / reopen, own wording); resolver hint. Project page:
"03 · Bộ ảnh thương mại" per material — suggestion + confirm "Dùng trực tiếp" or record "Smart Pattern Sync".

### Rules kept
Automatic QC only checks measurable facts (format, pixel size, file size, duplicate, slot code); visual criteria are
manual. Never cropped / stretched; non-square = FAIL. Publishable only when the pack is approved AND all 8 linked groups
are technically verified (today 0 / 8 → nothing publishable; honest). Resolver: same material + theme → default →
NEUTRAL → manual → missing; never another material / draft / archived / shape-incompatible pack. No AI call.

### Not in ST-A.3
Pattern Sync (only the request is recorded), render engine / logo compositing, export.

## ST-A.3 — founder production check (2026-12-09)

Reported by the founder on production: 4 tabs work; pack "Silicon Living Premium" created; 8 images S01–S08 uploaded and
detected as F01–F08; no duplicate; 800 × 800 standard copy derived from the 1254 × 1254 originals (originals kept);
manual QC saved at 7/8; no image approved because the functions are not technically verified.

- **Not accepted:** the full approval flow of ST-A.3 (image → pack → publishable) has not been exercised on production.
- **QC persistence after reload — verified:** SUPPER-APP read-only query (2026-12-09): the 8 images of "Silicon Living
  Premium" v1 (DRAFT) each store 7 `true` QC answers (`claimsMatchVerified` unchecked), `standardKey` present,
  1254 × 1254 originals, `approvalStatus` PENDING. The UI initialises the checklist from the stored row; a regression
  test was added (`tests/e2e/image-packs.spec.ts` "Manual QC saved at 7/8 survives a page reload").
- The founder decided **not** to ship a separate HOTFIX ST-A.3.1; the improvements move to ST-E (below).

## ST-E backlog (founder decision 2026-12-09)

Planned for ST-E, not implemented now:

| # | Item | Note |
|---|---|---|
| E-01 | Smart QC | pre-checks to reduce manual QC; never replaces human confirmation of visual criteria |
| E-02 | Quick Approval | approve an image right after a complete QC in one step |
| E-03 | Bulk QC | apply QC answers to several images at once (explicit selection) |
| E-04 | Bulk Approval | approve several QC-complete images at once (founder only) |
| E-05 | Separate design QC from functional verification | today `claimsMatchVerified` mixes both; split into design QC vs claim check |
| E-06 | Approve a design as reference independently of technical verification | "reference design approved" ≠ "publishable" |
| E-07 | Check the 800 × 800 standard copy | QC on the derived copy, not only on the original |
| E-08 | Warnings vs blocking errors | distinguish WARN (does not block) from FAIL (blocks) everywhere in QC |
| E-09 | Bulk logo insertion | on the 800 × 800 copy, 80 px safe zone; originals untouched |
| E-10 | ZIP export | per material / project, manifest without signed URLs |

Rule kept: **no commercial publication without technical verification of the functions** (publishable = approved pack ∧
8 groups technically verified). None of E-01…E-10 may bypass it.

## ST-B — Smart Theme Sync (2026-12-09)

### Checked first

- Plan (V1.3_UPGRADE_PLAN §6): Theme DNA (Zod, versioned), presets, local palette re-using `dna/image-dna.ts`, Manual AI
  prompt + JSON import, readability check, theme never touches product pixels, additive migration (versions + pointer).
- Re-used: `extractPalette` (Sharp), Manual AI helpers `parseManualJson` / `describeIssues` (`dna/manual-json.ts`),
  `CopyButton`, `LoadingButton` (Global Loading), ST-A.3 resolver + `CommercialProjectImagePack`, private storage.
- Not re-used on purpose: the DNA Analyzer provider path (paid APIs) — ST-B makes no provider call.

### Data (migration `20261217090000_v145_smart_theme_sync.sql`, applied to SUPPER-APP 2026-12-09 with PT-01)

| Change | Purpose |
|---|---|
| `ThemeDnaVersion` (new) | immutable Theme DNA versions per project: origin PRESET / LOCAL_PALETTE / MANUAL_AI / EDITED, preset code, `schemaVersion` theme-dna-1.0, `dna` jsonb, source images, base version; number assigned by the DB under a project lock; insert only (no UPDATE / DELETE grant) |
| `CommercialProject.themeDnaVersionId` / `themeConfirmedAt` / `themeConfirmedBy` | the confirmed version (same project only; time / user set by the DB) |
| `CommercialProjectImagePack.usage` PRODUCTION / PREVIEW | PRODUCTION keeps the ST-A.3 rule (approved version only); PREVIEW also accepts the draft, Direct Reuse only, never publishable. Existing rows default to PRODUCTION |
| `guard_project_image_pack()` replaced | same checks + PREVIEW branch |
| `app_health` + `smartTemplateB` | health / `supabase:check` |

No existing row is modified. 24 content groups, the Silicon Living Premium pack and its QC data are untouched.

### Theme DNA (strict schema `theme-dna-1.0`)

theme (preset, name, confidence) · dominant colours (1–5, HEX) · accent colours (0–5) · design style · commercial mood ·
motif groups · product shape (as seen; the project's confirmed shape always wins) · concept (ST-A.3 pack theme
NEUTRAL / CHRISTMAS / TET / CUSTOM + name) · uncertain fields · notes. Unknown keys are rejected; text with a number +
unit (mm, cm, kg, gsm, %…) is rejected — no technical specification can enter through a theme.

Presets: Neutral Living Premium, Christmas Premium, Lunar New Year Premium, Kids Premium, Family Premium, Japandi
Premium, Custom. Kids / Family / Japandi map to a CUSTOM pack concept of the same name. Preset palettes are design
starting points chosen by the user, not measurements.

### Three ways to fill it (no paid API)

1. **Preset** (one click) — suggested automatically from the project's theme text.
2. **Đo màu từ ảnh** — Sharp palette on the selected project images (commercial / lifestyle / mockup / Master Artwork),
   equal weight per image, near colours merged; measured on the whole image (background and props included), no
   semantic recognition claimed.
3. **Manual AI** — prompt with the exact images (in order) and the project facts already known (collection, materials,
   confirmed shape and sizes: not asked again; no specifications to be inferred); the pasted JSON (fenced or plain) is
   validated with the strict schema before it is loaded into the editor; nothing is saved before Lưu / Xác nhận.

Readability: WCAG contrast of the best palette colour on the main background; below 4.5 : 1 the safe dark / light text
colour is used and a warning is shown.

### Resolver (ST-A.3 extended)

Concept = confirmed Theme DNA (before confirmation: the preset suggested from the project theme, same as the editor).
Shape = project shape, else the confirmed DNA shape. Priority unchanged (same material + concept → default → NEUTRAL →
manual → missing). Candidates show compatibility (shape match / not restricted; incompatible never listed) and concept
match. Drafts appear only under "Bản nháp (chỉ xem trước / chuẩn bị)" and can only be used as PREVIEW; the suggestion
never picks a draft. Never another material; product pattern never changed.

### UI (project page → "03 · Đồng bộ hình ảnh")

Horizontal three-column layout: source images (select, measure) · theme & concept (7 preset buttons, name, confidence,
concept, style / mood / motif tags, shape) · palette (bar, editable swatches, readability preview). Below: Manual AI
panel, warnings (missing sources / material / shape, shape mismatch, low confidence, uncertain fields, contrast),
"Lưu bản nháp" / "Xác nhận chủ đề & tiếp tục" (scrolls to the packs), version history (open any version; none
overwritten), then "Bộ ảnh chất liệu đề xuất" per material. Seven nav items unchanged.

### Not in ST-B

ST-C renderer / templates, ST-D editor, ST-E QC / export (backlog above), Pattern Sync, any AI provider call, any change
to product pixels or artwork.

## V1.4 — direction change and PT-01 Template Editor MVP (2026-12-09)

Product direction: `V1.4_ARTWORK_TRANSFER_PLAN.md`. ST-B status before the change: complete locally, all tests green
(lint 0 · typecheck 0 · Vitest 571/571 · Playwright 51/51 baseline, re-run 2026-12-09 before PT-01), committed
`585b231`, migration `20261217090000` not applied to SUPPER-APP. ST-B code kept; step 03 of a project now says the theme
is optional.

### Audit (source code, 2026-12-09)

| Area | Found | Used by PT-01 |
|---|---|---|
| Commercial Image Packs (ST-A.3) | packs / versions / immutable image rows (SHA-256, 800 × 800 standard copy), slots F01–F08 | template = metadata on an image row |
| Image processing | Sharp (decode / resize / encode), `normalize/geometry.ts` (homography, bilinear sampling), `dna/image-dna.ts` palette | homography re-used; Sharp for I/O |
| Render libraries | none for perspective (no Canvas / WebGL / OpenCV on the server) | own inverse mapping in TypeScript |
| Global Loading / LoadingButton | yes | yes |
| Manual AI provider | prompt + JSON import helpers (`dna/manual-json.ts`) | not needed in PT-01 (fallback planned in PT-02) |
| Auto Save | `useAutoSave` (pack metadata) | not used: template versions are explicit and immutable |
| ZIP export | `library/zip.ts` (Phase 05 STORE zip) | not in PT-01 (PT-04) |

### Pilot on the real "Silicon Living Premium" images (read-only copy from the 2026-12-09 backup; local only)

| | F06 Kích thước (frontal) | F01 Chất liệu bề mặt (angled, right side out of frame) |
|---|---|---|
| Corners | measured from the black edge: (100, 528) – (1120, 1073) px | least squares from 5 correspondences with F06 (pattern transitions + corners), residuals 3–8 px; TR / BR outside the image |
| Physical ratio | 1020 ÷ 545 = 1.872 (from F06, confirmed for F01) | same |
| Edge band / corner radius | 0.85 % / 6.5 % of the short side | same; corners on the **top surface** (the 13 px black side thickness at the near edge is kept) |
| Pixels changed outside the mask | **0** | **0** |
| Render time (1254 × 1254, laptop) | ≈ 2.3 s | ≈ 2.4 s |

Findings: sun streaks and the Silicon grain are preserved on the new artwork; typography and scene are byte-identical;
text of the artwork stays sharp. Limitations seen: (1) with a very light artwork faint arcs of the old rings remain
visible (low-frequency light map; ≈ a few % of luminance) — the "Cường độ ánh sáng / vân" slider reduces it; PT-02 to
improve; (2) the edge band must be tuned to ±1 px per image (zoom + slider); (3) F01 corners off-frame are estimated,
so a person checks the result. Mesh Warp, brush masks and Bali / Cừu textures are not addressed.

### Data (migration `20261218090000_v146_pack_templates.sql`, applied to SUPPER-APP 2026-12-09 together with ST-B `20261217090000`: backup `backups/cloud-2026-12-09T07-09-09` → dry run listed exactly the two files → push → `supabase:check` all PASS → read-only check: counts and checksums of the 24 content groups and the 8 Silicon Living Premium images (SHA-256, manual QC, approval) identical before / after, new tables empty with RLS → `smoke-cloud` 39/39)

`CommercialPackTemplate` (insert-only versions; config immutable; version number, source SHA-256 and size set by the
database; render check only after a stored test render; test render written once; RLS member read / writer write, no
DELETE); storage delete policy recreated so stored test renders cannot be removed; `app_health.v14Pt01`. No existing
row modified.

### Code

`modules/commercial/pack-template.ts` (pure: schema `pack-template-1.0`, geometry, placement COVER / CONTAIN never
stretching, warnings, readiness), `artwork-transfer.ts` (pure engine), `pack-template-service.ts` (server: workspace,
overview, save version, preview 800 px, stored full-size test render, render check), `components/commercial/template-editor.tsx`,
pages `smart-template/master-template` (overview, replaces the placeholder tab) and `master-template/[imageId]` (editor).

### Tests

Unit `artwork-transfer.test.ts` (8: schema, geometry, no stretching, warnings, readiness, 0 pixels changed outside,
ghost < 10 % of the old contrast, grain kept, same mask at 1254 and 800 px ≥ 99.5 %, locks never painted); integration
`pack-templates.test.ts` (3: immutable versions, render check rules, stored render, original bytes unchanged, viewer /
anon refused, replaced image offers the old template, health); security test includes the new table; E2E
`template-editor.spec.ts` (corners by drag → preview before / after → save → reload restores → stored render → Đạt →
restore earlier version → overview statuses).

## V1.4 PT-01.1 — Artwork Upload UX update (2026-12-09)

Note: the "PT-01.1 FINAL AUTO MODE" specification itself was not received in this session; this update implements the
Artwork Upload UX request only. "STRICT AUTO MODE" is interpreted as: size and ratio are detected automatically and
compatibility is checked automatically; nothing is ever cropped, stretched or padded automatically — an incompatible
artwork only shows a warning, and in the Template Editor a person must choose crop / padding explicitly before a test render.

| Item | Status |
|---|---|
| Reusable `components/commercial/artwork-upload.tsx`: styled dropzone (Cloud Upload icon, "Nạp Artwork", PNG / JPG / WebP, "+ Chọn Artwork", "Chọn từ Kho Artwork"), drag & drop on the whole component, no native file text | COMPLETE |
| Preview state: thumbnail with its real ratio (object-contain), file name, source, pixel size, ratio group (exact "3:2" vs "≈ 16:9" vs "tỷ lệ riêng"), shape only from Kho Artwork plan data, load status, template compatibility; Thay ảnh / Gỡ ảnh | COMPLETE |
| Kho Artwork picker (re-uses `library.ts` `loadLibrary` / `filterLibrary`): search by name / code, thumbnails, approval status (revoked = not selectable), filters by stored shape and ratio group; the approved file is read in place (`artwork-source.ts`), no copy | COMPLETE |
| Automatic size → ratio → compatibility (`modules/commercial/artwork-input.ts`, tolerance 1.5 % as in the DNA analyzer); saved mapping re-used: the editor checks against the open template, the production step against every saved template | COMPLETE |
| Global Loading: `ProcessingStatus` with the real stages (Đang đọc Artwork → Đang nhận diện tỷ lệ → Đang kiểm tra Template tương thích → Đã sẵn sàng); buttons disabled while busy; clear error + "Thử lại" | COMPLETE |
| Integration A — Template Editor: replaces the native input; STRICT (automatic COVER only when the ratio matches; otherwise explicit choice required) | COMPLETE |
| Integration B — Sản xuất bộ ảnh: "Artwork Transfer · Bước 01 — Artwork đầu vào" with compatibility against saved templates; steps 02–03 stated as PT-03, not simulated | COMPLETE |
| Local files are never uploaded by the component (test renders keep the PT-01 rule: stored only on "Lưu ảnh render thử") | COMPLETE |

Tests: unit `artwork-input.test.ts` (ratio groups, STRICT tolerance), integration `artwork-source.test.ts` (Kho Artwork
list / search / status, file read in place = approval SHA-256, preview stores nothing, revoked not usable), E2E
`artwork-upload.spec.ts` (styled dropzone, drag & drop, picker, ratio, replace, remove, error + retry, WebP, Kho Artwork
picker search / empty / Escape, reload, nothing uploaded) and `template-editor.spec.ts` (compatible artwork → automatic;
incompatible → warning + preview blocked until an explicit choice).
Found while testing: `@container` (CSS containment) inside the editor's `<fieldset>` collapsed the component to 0 px;
replaced by a `compact` prop.

## V1.4 PT-01.2 — Smart Auto Surface Detection (2026-12-09)

Note: the "PT-01.2 Neutral Blank" specification referred to by the request was not received in this session, and no
Neutral Blank photos (Silicon F06 / F01 Neutral Blank) exist locally. Detection was built and measured on the real
Silicon F06 / F01 originals; the two Neutral Blank photos must be tested by the founder when available.

**What it does** (`src/modules/commercial/surface-detect.ts`, pure TypeScript, deterministic, no AI call, nothing stored):
- primary cue = the thin black Silicon rim (max(R,G,B), so dark brown text / shadows are not "black"); the large thin
  dark component gives a seed inside the mat;
- rough row / column scans (thick dark print areas are crossed, not mistaken for the rim) → RANSAC lines;
- two-pass refinement in a window around each line: darkest pixel = rim centre, half-level crossings give the inner
  boundary (print → rim, sub-pixel) and the outer boundary (rim → floor); a side must be a thin rim (image recovers
  beyond it), lie outside the whole rim (convex hull) and cover ≥ 30 % of the rim extent;
- a side without a black rim (lit far edge) = most continuous straight colour step anchored on a rim side → "EDGE",
  always "Cần kiểm tra lại";
- a side outside the photo is never guessed: corners kept from the current saved / person-set configuration
  (projected on the visible sides), otherwise FAILED;
- corner radius fitted in the product plane (local affine fit at a rim corner when a side is outside the photo);
- confidence = inliers × residual × coverage × rim consistency; DETECTED only with 4 rim sides, no crop, ≥ 0.85.
- `inner` = printed surface = the perspective mapping quad (edge inset 0, the rim lies outside and is never painted);
  `outer` = visible outline incl. rim (protected). The physical ratio is never inferred: `productAspect` is kept.
- OpenCV was not added (no native / 8 MB WASM dependency needed for this cue); SAM / local segmentation not installed
  (assessment: only worth it for materials without a rim — Bali / Cừu — and still only as a proposal).

**Integration**: `pack-template-service.ts#detectTemplateSurface` (≤ 1600 px copy, comparison with the last saved
version = the person-accepted mask: IoU / missed / extra / max corner px), `detectSurfaceAction`, optional
`detection` metadata in `pack-template-1.0` (`{version, status, confidence, reviewed}`; old configs stay valid; schema
refuses NEEDS_REVIEW without `reviewed`; any manual geometry change removes it). Template Editor: primary button
"Tự nhận diện mặt thảm" / "Nhận diện lại", statuses Đang nhận diện / Đã nhận diện vùng bề mặt / Cần kiểm tra lại /
Không nhận diện được, ProcessingStatus, per-side report, mask view, detected outline, undo, review checkbox, version
badge "Tự nhận diện · x%"; corners / polygon / locks / inset / radius / lighting moved into "Thiết lập nâng cao".
Nothing is saved automatically; no new navigation item; no migration.

**Results on real photos (local, 1254 px)**

| Photo | Status | Confidence | Time (detection) | Notes |
|---|---|---|---|---|
| Silicon F06 original | Đã nhận diện vùng bề mặt | 92 % | ≈ 0.3–0.5 s | 4 rim sides, fit RMS 0.08–0.35 px, rim ≈ 4 px, radius 11.25 %; manual pixel-profile check: boundary within 0.5 px on each side; render 0 px changed outside |
| Silicon F01 original (no saved config) | Không nhận diện được | — | ≈ 1.0 s | right side outside the photo: not guessed |
| Silicon F01 original (with PT-01 prototype config as v1) | Cần kiểm tra lại | 55 % | ≈ 1.0–1.6 s | bottom / left = rim, top = colour step (96 %), right = kept corners; vs v1: IoU 97.0 %, missed 2.8 %, extra 0.2 % |
| Silicon F06 / F01 Neutral Blank | not tested | — | — | photos not available |

Finding: the PT-01 prototype F06 corners (x = 100 px) were 41 px left of the real mat edge (x ≈ 141 px): the prototype
render painted the floor there. The detected F06 region fixes this.

**Limitations**: needs a thin dark rim (Silicon); Bali / Cừu → FAILED, manual. Assumes the mat is roughly axis-aligned
(< 45°). Lit far edges without a rim are lower-trust. Cropped photos depend on the kept corners: on F01 the far
top-left corner shows a small strip of old print with the prototype corners (radius / plane distortion) → must be
checked or adjusted in "Thiết lập nâng cao". Occluding objects (hands, feet) are not detected: locks stay manual.

**Tests**: unit `surface-detect.test.ts` (5, synthetic mat with known geometry: corners < 2 px, radius, rim
preserved byte-identical, cropped FAILED / NEEDS_REVIEW, no-rim and black object FAILED, schema), integration
`surface-detect.test.ts` (stores nothing, source SHA unchanged, compare with saved v1, unreviewed NEEDS_REVIEW refused,
no AI usage), E2E `surface-detect.spec.ts` (+ `template-editor.spec.ts` opens "Thiết lập nâng cao").
Synthetic tests never replace the founder's acceptance on real photos.

## V1.4 PT-01.2 refinement — Auto Corner Refinement & Smart Auto Fit (2026-12-09)

Founder acceptance on production (F06 Silicon Living Premium) reported: (1) the surface mask not exactly on the four
rounded corners; (2) a 3:2 artwork (1.500) on a template configured at 1.609 (6.8 % off) blocked by STRICT AUTO.

**1 — Auto Corner Refinement** (`surface-detect.ts`): the rounded corners were a uniform-radius model in the product
plane built from the DECLARED ratio — a declared ratio different from the real one (1.609 vs ≈ 1.87 measured on the
F06 photo used here) turns real circular corners into ellipses in that plane, so the model drifts at the corners. Now:
41 rays per corner from the model arc centre, sub-pixel print → rim crossing (bilinear), thin-rim + recovery checks,
3-ray median; the traced points form the printed-surface outline (`outline`, clipped to the photo, ≤ 200 points) and
the proposal uses `surfaceMode: POLYGON` (existing schema) while the 4 perspective points (`quad`) stay for the
mapping. Corners without two rim sides / outside the photo keep the model arc (reported per corner: TRACED / MODEL /
OUTSIDE, with the model-vs-traced deviation in px).
Measured on the F06 photo available locally (1254 px): model vs traced mean 0.2–0.45 px, max 0.7–1.4 px (declared 1.872
and 1.609); 8× crops of the four arcs (original / model / traced) show no old print and no rim overpaint. The
founder's production observation could not be reproduced here (production data is not used for tests); the traced
outline removes the dependency on the declared ratio / radius (unit test: IoU > 0.99 with the true surface for
declared 1.872 AND 1.609). F01: BL traced (model was 0.86 px mean / 2.24 px max off), TL = model (top edge has no rim).

**2 — Smart Auto Fit** (`auto-fit.ts`, pure; `planAutoFit` + `planAutoFitAction`, analysis on a ≤ 512 px copy):
- EXACT (≤ 1.5 %) → cover automatically (unchanged STRICT default);
- EXTEND → only when both edges to grow are a simple background (uniform over a thin band, smooth along the edge),
  no border frame within 6 % of the edge, nothing touching the edge, ≤ 10 % per side; render repeats the edge pixels
  (`fit: "EXTEND"`, content untouched); the server refuses EXTEND for an artwork that fails the analysis and refuses a
  stored test render without `extendAccepted` (person's acceptance);
- NONE → reasons: deviation, why each edge cannot grow (frame / text touching / patterned background / > 10 %), what
  a cover would cut and whether the cut zone holds content; cropping is never automatic;
- template ratio checked against the material's VERIFIED sizes (approved profile only: MATCH / NO_MATCH / NO_DATA),
  never changed automatically; verified sizes matching the artwork and other saved templates with the artwork ratio
  are listed;
- Template Editor: "Tự khớp Artwork" panel + acceptance checkbox; the manual fit select only for admins when there is
  no automatic option (or in advanced settings). Sản xuất bộ ảnh step 01: decision per saved template, no ratio / crop /
  mask control (Zero Configuration).

Representative 3:2 artworks (the real "Lộc đến nhà" file is not available locally — synthetic stand-ins) on the F06
photo at 1.609: simple cream background → EXTEND 3.6 % per side (render 0 px changed outside, seamless); border frame
1.4 % from the edges → NONE ("khung / đường viền", cover would cut the frame); text touching the edges → NONE; text
≈ 5 % from the edges → EXTEND with a layout note.

**Limitations**: background extension only for flat / smooth edges (no texture synthesis, no AI); a design whose frame
or text sits on the edge needs an artwork at the right ratio or a template of that ratio; light artworks still show
the faint lighting-layer arcs known from PT-01; corner tracing needs the black rim on both adjacent sides.

**Tests**: unit `auto-fit.test.ts` (5), `surface-detect.test.ts` (+ corner refinement with a wrong declared ratio),
integration `auto-fit.test.ts` (EXTEND refused for a framed artwork, stored render needs acceptance, nothing stored by
previews, source SHA, no AI), E2E `auto-fit.spec.ts` (editor + production step).

**Verification gate (2026-12-10, LOCAL stack)**: `pnpm lint` ✅ · `pnpm typecheck` ✅ · Vitest 56 files / 598 tests ✅ ·
Playwright 55 / 55 ✅ · `pnpm build` ✅. No migration, nothing pushed. Real-photo acceptance on production (F06 / F01
with the real "Lộc đến nhà" file) remains with the founder; the lighting / texture layer still lets faint arcs of the
old print show through on light artworks (PT-01 limitation, unchanged here).

**Deployment status (2026-12-10)**: technically deployed to production (no migration; SUPPER-APP data, source images,
Commercial Image Packs, QC and template versions untouched). **Commercial quality NOT accepted yet** — open items for
the founder's acceptance on production:
- ghost pattern: faint arcs / texture of the old print show through the lighting layer on light artworks;
- the real "Lộc đến nhà" artwork has not been tested (synthetic 3:2 stand-ins only);
- Auto Corner Refinement must be checked directly on the production F06 / F01 photos;
- Smart Auto Fit extends the background only under the safe conditions (simple edge, no frame / text at the edge,
  ≤ 10 % per side); otherwise STRICT blocks with reasons.
PT-02 not started.


## V1.4 PT-01.2 — Smart Partial Surface Detection (2026-12-10)

Founder acceptance on production: F06 works (DETECTED, 164-point mask, render OK); F01 (right side outside the photo,
two right corners invisible, top side without a clear dark rim) was refused ("Không nhận diện được" → manual setup).

**What changed** (`surface-detect.ts`, same pipeline, no new engine, no AI):
- **Four separate notions**: visible surface mask (`outline` → `polygon`, measured, clipped to the photo); full product
  geometry (`quad`, the 4 perspective points, may lie outside the photo — schema range −2…3); physical ratio
  (`productAspect`, confirmed by a person, never measured); perspective (focal range + horizon, reported).
- **Perspective reconstruction of ONE side outside the photo** (`reconstructMissingSide`): pinhole camera, square pixels,
  principal point at the centre, focal length unknown. The two measured adjacent sides give v1; the opposite measured
  side passes through v2 with v1 ⟂ v2 for the camera; the confirmed ratio fixes the missing side; projected back.
  Every focal length 0.55–10 × image side is tried; a candidate is kept only when (a) the missing side AND the start of
  its rounded corners are outside the photo (the photo shows the adjacent sides straight up to the frame), (b) the
  horizon lies above the mat (product on a floor, upright photo — this removed a "camera under the plane" solution on
  F01), (c) all corners in front of the camera, convex quad.
- **Choice between perspectives by the rounded corners** (`narrowByCorners`): the traced corner arcs must be circles of
  one radius in the product plane; geometries whose residual is not clearly worse than the best stay candidates (band =
  max(χ²₁ 95 % band, 1.15 × best + 0.03 px) — real photos fit circles to ≈ 0.3–0.45 px only, measured on F06), fine pass
  at ≈ 0.8 % focal steps. Unique = visible artwork points move ≤ 2 % of the shorter image side between all candidates.
- **Statuses**: DETECTED ("Đã nhận diện toàn bộ bề mặt"), PARTIAL ("Đã nhận diện bề mặt bị cắt": unique reconstruction,
  or a kept configuration consistent with the measurements; confidence over the measured sides ≥ 0.85), NEEDS_REVIEW
  ("Cần xác nhận phối cảnh": reference + 1–2 alternatives, one-time admin choice + check before saving), FAILED ("Không đủ
  dữ liệu", e.g. no confirmed ratio). Never auto-saved; NEEDS_REVIEW never saved unreviewed (schema).
- **Kept configuration**: an admin's saved perspective that is consistent with the measured sides is kept on the next
  detection (PARTIAL, "khớp cấu hình đã thiết lập") — production staff never redo it. A unique corner-based
  reconstruction wins over an inconsistent old configuration.
- **Detection fixes**: a colour-step side crossed by the continuing rim of a neighbouring side is a print edge, not the
  mat side (false "right side" on a brown disk); corners next to a side without a black rim also accept a thin LIT rim
  (relative dip ≥ 60 levels, ≤ 70 % of the inside) — F01 TL corner now traced (the model arc left old print visible);
  partly traced corners (≥ 40 % rays) help choosing the perspective but are not used for the mask.
- **Artwork transfer** unchanged: the artwork is mapped on the full geometry (cover, never stretched), only the visible
  mask is replaced, the part outside the photo is simply cut by the frame.
- **Editor**: "Bề mặt bị cắt" panel (side, mode, ambiguity, focal range, arc fit), perspective options (`persp-option-i`)
  for an admin when not unique, canvas margin grows to show corners outside the photo.

**Results** (local, no AI; 1254 px photos):
- Synthetic mats from a REAL camera projection (`cameraQuad`), right side cut: f 0.85 / 1.6 / 4 → PARTIAL, unique;
  visible artwork within 3.4–5.9 px of the true mapping; visible mask IoU > 0.99.
- F01 Silicon (local copy of the photo): left / bottom rim, top colour step (96 %), right side reconstructed; TL and BL
  corners traced (old print gone at TL); the two corners do not fit circles well (≈ 1 px) and the perspective stays
  ambiguous (visible artwork moves 140–360 px between candidates depending on the declared ratio 1.5 / 1.609 / 1.872) →
  NEEDS_REVIEW with reference + alternatives; after the admin's choice + save the next detection is PARTIAL (kept).
- F06 regression: unchanged (DETECTED 0.917, 4 corners traced, same corners / radius).

**Limitations**: only ONE side outside the photo (two or more → kept corners / manual setup as before); needs the
confirmed ratio (no ratio → "Không đủ dữ liệu"); assumes a floor product in an upright photo, square pixels and a
centred principal point (cropped / tilted-lens photos may be ambiguous); AI-generated photos may not follow one exact
perspective (F01: corner arcs ≈ 1 px from circles) → the admin choice; small mats (short side with < 20 rim samples)
still fail; the 2 % uniqueness tolerance is a design choice (the true mapping was within 0.5 % on synthetic photos);
ghost pattern of the old print on light artworks (lighting layer, PT-01) unchanged.
