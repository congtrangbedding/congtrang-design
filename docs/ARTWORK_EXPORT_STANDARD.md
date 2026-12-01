# Artwork Export Standard (Phase 05)

All exports are **founder-only** (server check + RLS on `ArtworkExportEvent`), require an ACTIVE master with an
ACTIVE approval (`record_export` refuses otherwise) and are recorded (COMPLETED or FAILED with the reason).

| Export | Route | What is delivered |
|---|---|---|
| A. Original master | `/kho/<code>/tai-xuong?loai=goc` | redirect to a 5-minute signed URL of the immutable original (byte-identical; original format; never re-encoded) |
| C. Preview | `…?loai=xem-truoc` | the stored compressed WebP preview |
| B. Production derivative | `…?loai=san-xuat&spec=<id>` | generated on demand from the original after a SHA-256 check, per a configured supplier spec |
| D. Package (artwork or collection) | `/kho/goi?a=<code>` or `?bo=<HM-CB-…>`, `ho=EXTERNAL|INTERNAL`, `dang=zip|manifest` | ZIP (size-limited) or manifest.json; individual files from the collection page |

## Production derivative rules

- Downscale only to the supplier's pixel size; a smaller original is refused ("không phóng to"): upscaling does not
  create real detail. Ratio must match within 1 %; nothing is stretched or cropped automatically.
- Formats: keep original, PNG, JPEG (quality 100, 4:4:4), TIFF (LZW). sRGB tagging and DPI metadata when configured.
- CMYK conversion is not supported (refused with an explanation). No mockups, backgrounds or frames.
- Supplier specs (Cài đặt → Thông số nhà in): physical size, pixel size, target DPI, format, colour profile, safe
  margin, bleed, max file size, notes. No default 300 DPI. Safe margin / bleed are recorded for the supplier but not
  applied to the artwork.

## Packages

```
HM-CB-0001/
  artworks/HM-SEASONAL-0001.png   (approved originals, original extension)
  manifest.json                    (schema 1.0, validated; see COMBO_IMAGE_FACTORY_HANDOVER.md)
  README.md                        (Vietnamese summary)
  quality-summary.json             (INTERNAL profile only)
```

- Built by reading every original one at a time and verifying its SHA-256 against the approval; any missing file,
  revoked approval, incomplete collection (n/expected), duplicate or checksum mismatch fails the export.
- EXTERNAL profile (suppliers, Combo Image Factory): no founder comments, scores or AI evaluations. INTERNAL adds
  quality-summary.json (founder scores, AI evaluation summaries, QC status).
- ZIP (STORE, no compression; images are already compressed) is built in memory and limited by "Giới hạn tải ZIP"
  (default 4 MB because serverless responses are limited to about 4.5 MB). Larger packages: download manifest.json and
  each file individually (signed URLs) and verify with `sha256sum`.
- No credentials, tokens or permanent URLs are written into packages.
