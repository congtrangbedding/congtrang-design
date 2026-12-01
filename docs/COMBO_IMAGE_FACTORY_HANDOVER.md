# Combo Image Factory Handover (Phase 05)

A lightweight **file-based** handover: the Studio exports approved flat Master Artworks with a manifest; the existing
HOMIES Combo Image Factory (separate tool) produces the material mockups. **No automatic integration is implemented.**
No mockups, textures or commercial images are produced here.

## Manifest (schema 1.0, `src/modules/library/manifest.ts`, validated with Zod before every export)

```json
{
  "schema_version": "1.0",
  "brand": "HOMIES",
  "profile": "EXTERNAL",
  "generated_at": "<ISO time>",
  "collection_id": "HM-CB-0001",
  "collection_name": "<from the project>",
  "product_line": "SEASONAL",
  "product_type": "COMBO_3",
  "expected_artwork_count": 3,
  "approved_artwork_count": 3,
  "collection_identity": { "…": "from the approved brief" },
  "artworks": [
    {
      "artwork_id": "HM-SEASONAL-0001",
      "title": "…",
      "approved_version_id": "…",
      "approval_id": "…",
      "approved_at": "…",
      "filename": "artworks/HM-SEASONAL-0001.png",
      "mime_type": "image/png",
      "exact_text": "An khang",
      "width_cm": 60, "height_cm": 40, "aspect_ratio": "3:2", "shape": "RECTANGLE",
      "pixel_width": 1536, "pixel_height": 1024, "file_size_bytes": 123456,
      "sha256": "…",
      "approval_status": "APPROVED",
      "print_validation_status": "DIGITAL_QC_PASSED"
    }
  ],
  "supported_materials": ["BALI", "CUU", "SILICON"],
  "material_names": { "BALI": "nỉ / felt", "CUU": "lông / plush", "SILICON": "cao su / rubber" },
  "downstream": { "commercial_image_size_px": "800x800", "note": "…" }
}
```

Validation: approved count = artworks = expected count; unique artwork ids, versions and filenames; SHA-256 format;
every manifest file present with the same checksum; no extra artwork files. Values come only from database records.

## Rules for the downstream workflow

- The same approved flat design is used for all materials; material textures are applied only to mockups.
- 800×800 px is the default commercial image size downstream; it is not the Master Artwork size.
- `print_validation_status` other than `PRINT_SAMPLE_APPROVED` does **not** mean print-ready.
- Verify files: `sha256sum artworks/*` must match `manifest.json`.
