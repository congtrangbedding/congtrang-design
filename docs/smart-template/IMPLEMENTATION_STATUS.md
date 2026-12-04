# HOMIES Smart Template V1.3 FINAL — Implementation Status

Phase 06 — Smart Template. Founder approval 2026-12-04: 7th nav item "Smart Template" (internal tabs), scope extended to
commercial image production in this app, start with **ST-A only**.

| Step | Content | Status |
|---|---|---|
| U00 | Audit & compatibility | ✅ COMPLETE (`ddade0d`) |
| **ST-A** | Foundation & data model (U01 + U03 data) | ✅ COMPLETE · migration applied to SUPPER-APP 2026-12-04 · code pushed after the migration |
| **ST-A.1** | Lean Premium UX refinement (two columns, mode at the top, grouping A / B, asset library, several sizes) + Material Library JSON import | ✅ COMPLETE locally · ⏳ migrations `20261213090000` + `20261214090000` awaiting approval · not pushed |
| ST-B | Visual Theme DNA & Theme Sync (U02) | NOT_STARTED |
| ST-C | Renderer, 9 + 6 templates, M08 (U06 + U10 core) | NOT_STARTED |
| ST-D | Production workspace, editor, autosave (U07 + U09) | NOT_STARTED |
| ST-E | QC, approval invalidation, export ZIP (U08 + U10) | NOT_STARTED |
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
