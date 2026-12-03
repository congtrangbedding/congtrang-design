# Phase 05.1 — Product background removal / reference normalization

Turns a photographed product (rug in a room, marketplace photo with banners) into a normalized REFERENCE artwork:
the product area only, flattened when photographed in perspective, transparent outside the product. Deterministic image
processing, no generative AI, no new paid service, no GPU / Python server.

## Flow (Bộ nhớ HOMIES → reference detail → "Chuẩn hóa ảnh sản phẩm")

1. Choose a method: **Làm phẳng 4 góc** (rectangular rug in perspective), **Cắt hình chữ nhật**, **Tách vùng tròn /
   ellipse** (round rug; optional affine "fit to circle" only when the user is sure it is round), **Tách theo đa giác**
   (special shapes, up to 64 points), **Ảnh đã phẳng, giữ nguyên**.
2. Adjust the region: drag handles, zoom, add / remove polygon points, reset. Optional **AI đề xuất vùng sản phẩm**
   (existing vision providers; normalized 0–1 coordinates; never assumed correct; paid calls need an estimate and a tick).
3. **Xem trước kết quả** renders in the browser (same geometry code as the server) from the preview image.
4. Confirm and **Lưu vùng chọn và tạo ảnh chuẩn hóa** (or save the region only and process later in
   "Phân tích DNA nhiều ảnh → Chuẩn hóa ảnh hàng loạt").
5. The server renders from the untouched ORIGINAL (checksum verified), stores a new PNG with transparency + WebP
   previews, measures the palette on product pixels only, and displays it. Views: **Artwork chuẩn hóa / Ảnh gốc / So
   sánh trước / sau**; any processed version can be displayed again, or the original.

## Geometry (`src/modules/normalize/geometry.ts`, pure TypeScript)

4-point homography (Gaussian elimination) with inverse mapping and bilinear sampling; rectangle crop; ellipse and
polygon masks with 2×2 supersampled edges. The output ratio for the 4-point mode is the user's (an estimate from the
edge lengths is offered); physical size in cm is never inferred. Output long side ≤ 4096 px and never larger than the
photographed product; working resolution ≤ 6144 px. Pixels are only resampled: no redrawing, recolouring, text
changes, HOMIES signature or inpainting; occluded parts stay as photographed.

## Data (migration `20261206090000_phase051_reference_normalization.sql`)

- `ReferenceRegionDetection`: AI suggestions (immutable; cached per image checksum + provider/model/prompt version).
- `ReferenceNormalization`: confirmed regions (`REGION_CONFIRMED`) and outputs (`PROCESSED`, set once by
  `complete_reference_normalization`). Immutable otherwise; no delete. `ReferenceArtwork.normalizationId` = displayed
  output (`set_reference_normalization`, guarded to a processed output of the same reference).
- Storage: outputs under `references/normalized/…` in the private `homies-references` bucket; previews in
  `homies-previews`; the delete policy now also protects them. Originals are never touched.
- RLS: members read, writers (FOUNDER / EDITOR) create; VIEWER and non-members cannot.

## Smart colour

The palette is measured on the processed output, ignoring transparent pixels (outside the mask), so floors, walls and
banners are excluded. Shares use the largest-remainder method so displayed percentages add up to exactly 100 %. DNA
analysis of a reference with a displayed normalization measures its palette there (`technical.paletteSource =
NORMALIZED_PRODUCT`; the cache key includes the normalization).

## Measured quality (synthetic fixtures only, `tests/unit/normalize.test.ts`)

| Case | Measurement |
|---|---|
| Rectangular rug in perspective (known homography) | mean colour error 0.4 / 255 vs the flat original |
| Star-shaped product (polygon) | mask IoU 99.2 % with the true shape |
| Occluded product | occluder kept: 8.3 % of output pixels (expected 8.3 %), nothing reconstructed |
| Round rug + floor + banner | palette = product colours only, sum 1.000 |
| Flat artwork | byte-identical pixels |
| Several products | only the confirmed product's colour remains |

These numbers are on synthetic images with exact outlines. **Real photographs were not measured**: lens distortion,
curled or wrinkled rugs, soft shadows and imprecise manual corners will lower the quality; the founder judges each
result in the before / after view. Live AI region suggestions are UNVERIFIED (Mock and simulated providers only).

## Limits

- Ellipse → circle correction is an affine approximation (opt-in); true perspective correction of round rugs needs
  more geometric information than an outline.
- Browser preview needs the storage CORS headers (Supabase signed URLs provide them); if it fails, the server still
  renders from the original.
- Batch processing renders confirmed regions only, one request at a time while the page is open.
