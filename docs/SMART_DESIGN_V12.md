# HOMIES AI Design Studio — LEAN PREMIUM V1.2 (Phase 05.2 — Smart Design Experience)

Image normalization fixes + Smart Shape Detection, and the Smart Creative Brief (select instead of typing). Migration
`20261208090000_v120_smart_design.sql` (additive). No GPU, Redis, Python server, new paid service or new menu.

## 1. Audit and reproduced defects (2026-12-03)

Reproduced with failing tests before fixing (`tests/unit/v120-repro.test.ts`):

| Defect | Effect | Fix |
|---|---|---|
| Stored width/height ignored EXIF orientation (phone photos, orientation 5–8) | region editor aspect, ratio estimate and default regions wrong for rotated photos | `validateImage` reports displayed dimensions; the editor also uses the LOADED image size |
| The measured PHOTO ratio was added as a tag ("3:2" for a 900×600 photo) | photo frame confused with product ratio | ratio tags are never added automatically |
| Concave / degenerate / self-intersecting regions accepted | garbage homography, empty outputs only detected after storing | `geometryProblem()` in the schema: convex quad, minimum area / edge, simple polygon; UI blocks confirmation |

Not reproduced (verified working): pointer → normalized coordinate mapping under zoom (coordinates are relative to the
image element), alpha of mask outputs, original preservation.

## 2. Checklist

- [x] A. Audit · B. reproduce defects · C. geometry / coordinate fixes
- [x] D. Smart Shape Detection (`normalize/shape-detect.ts`, pure TS, browser + server, no AI)
- [x] E. Normalization QC (`qualityControl`), variants, MANUAL_UPLOAD, shape-aware methods, occlusion flag
- [x] F. Library labels, thumbnail priority, original / normalized toggle
- [x] G. Product-only palette (unchanged mechanism; warning when the region is not confirmed)
- [x] H. DNA / Smart Score compatibility (exact image version recorded; preferred image change → "có thể lỗi thời")
- [x] I. Smart Option Catalog (`CreativeOption`, 164 initial options) · J. guided UI · K. memory suggestions
- [x] L. Quick Start · M. optional AI Auto Brief · N. Creative Director integration (same engine)
- [x] O. loading + auto advance reuse · P. migration · Q. tests · R. build · S. docs

## 3. Image workflow

Priority for the product region: user-confirmed region → local detection (`detectShape`) → optional paid AI region
suggestion (existing, authorized) → manual selection. Detection only proposes; the user confirms type, shape and region.

- Image types FLAT_ARTWORK / COMMERCIAL_PHOTO / PRODUCT_MOCKUP / UNKNOWN; shapes RECTANGLE / SQUARE / ROUND / OVAL /
  IRREGULAR / UNKNOWN (silhouette-based, never the photo frame). Flat artwork with confident detection → original kept.
- Variants: ORIGINAL (the stored original), ORIGINAL_FLAT, CROP_ONLY, PERSPECTIVE_CORRECTED, MASK_EXTRACTED,
  MANUAL_UPLOAD; AI_RECONSTRUCTED is reserved and never produced (no paid reconstruction).
- QC per output: decode/size, transparency vs method, content, frame contact, stretch vs measured quad, orientation,
  shape vs method, occlusion, resolution (information only). Any warning → "Cần xác nhận".
- Editor: 4 corners, rectangle, circle (pixel-true), ellipse, polygon, zoom, pan, undo (Ctrl+Z), reset, before/after
  preview, manual shape override, "bị che một phần".

Measured on synthetic fixtures only (`tests/unit/shape-detect.test.ts`, `tests/integration/v120-normalize.test.ts`):
perspective rectangle with banner, square, round with banner, oval, star, flat artwork, 800×800 photo of a 3:2 rug,
portrait photo of a landscape rug, busy background (→ low confidence). **Accuracy on real photographs is not
measured**: textured floors, shadows, low contrast, rugs touching the frame and occlusion reduce it.

## 4. Smart Creative Brief

Modes: Chọn nhanh (default, zero AI), AI đề xuất (one optional structured request, estimate + confirmation, cache by
input + provider/model/version + catalog version, manual JSON import), Nhập thủ công (original form, label now "Nội dung
chữ chính xác trên artwork"). Quick Start delegates customers / style / palette / characters / motifs to the EXISTING
concept request (no extra call). Selections map into the existing project fields; the full selections are stored as
`DesignProject.briefSelections` (names copied, catalog edits never change a project). Per-artwork size / shape is applied
when the brief creates its plans. NO_TEXT = explicit empty exact text with an explicit "no text" instruction in prompts.

Catalog: 13 categories, relations (product lines, themes, styles), aliases, HEX, size attributes (unverified SKU
candidates), sources SYSTEM / USER / APPROVED_REFERENCE / TREND_EVIDENCE / SALES_EVIDENCE (evidence sources require a
URL; none exist yet). Managed in Bộ nhớ HOMIES → Danh mục sáng tạo (add, edit, archive, approve, relations, aliases,
palettes, sizes); discovery from confirmed reference DNA creates PENDING_REVIEW options (no AI).

Memory suggestions: Golden / Positive references by relevance with a bounded quality bonus (Smart Score, learning
value), at most two per style; negative references only as warnings; confirmed product palettes only.

## 5. Known limitations

- Shape detection accuracy on real photos unmeasured; live AI Auto Brief unverified (fake providers in tests).
- Product size presets are candidates, not verified HOMIES SKUs.
- Catalog options are creative suggestions, not market trends (Phase 06 will bring evidence).
