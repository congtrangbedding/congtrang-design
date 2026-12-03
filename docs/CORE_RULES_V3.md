# HOMIES Ecommerce Lean Core Rules V3.0 (Phase 05.3 · Lean Premium V1.3)

HOMIES (ecommerce, Home & Living, rugs) owns market research, ideas, design, brand, commercial imagery and sales.
The independent factory owns production technology, printing, print-file specifications, process and finished-goods
quality. HOMIES AI Design Studio therefore contains no production management.

## Rules

| Code | Rule | Type | How it is checked |
|---|---|---|---|
| HM-R01 | Sức hút thị giác | SOFT_RULE | Smart Score `visualImpact` (30) |
| HM-R02 | Chất lượng thẩm mỹ | SOFT_RULE | Smart Score `artisticQuality` (20) |
| HM-R03 | Sáng tạo khác biệt | SOFT_RULE | Smart Score `creativeDifferentiation` (20) |
| HM-R04 | Tiềm năng thương mại | SOFT_RULE | Smart Score `commercialPotential` (30), an AI hypothesis without sales data |
| HM-R05 | Tiêu chuẩn HOMIES | HARD_RULE | HOMIES designs only: exact text, small HOMIES signature, ratio / orientation, flat artwork without mockup / watermark / foreign logos. From existing technical QC + human checks (no AI); enforced by the approval gate. Never required on external reference images. |

No rule imposes a fixed style or colour. Founder expert rules (HM-RULE-xxxx) remain Founder Intelligence and are untouched.

## Smart Score V3.0 (`smart-3.0`)

Four criteria, 100 points, scored by the AI inside the single LEAN DNA request (`lean-3.0`); no separate rule request.
Learning value: a short comment (`learningNotes`), no score. Totals computed by the app; missing ≠ 0; rank only when
complete. Earlier scores (`smart-1.0`, V1.0) are kept, never re-scored, labelled as an older rubric and excluded from
V3.0 score bands and score sorting (no conversion method exists). No "V2.0" exists in this repository: none recorded.
`CoreRuleVersion` stores V1.0 (RETIRED) and V3.0 (ACTIVE); a test keeps it in sync with the code.

## Retired from the interface (data and modules kept, nothing deleted)

Supplier print specifications (Cài đặt), "Kiểm tra in" and production downloads (Kho), print DPI setting and the
DPI / print checks of new technical reports. Earlier QC reports, print specifications and export history are unchanged.
Not implemented: print quality analyzer, CMYK / DPI validation, machine / production workflow, manufacturing
evaluation, material testing, print-ready file generation. Kept: Master Artwork, sizes / ratios, shapes,
personalization, combos and collections, Bali / Cừu / Silicon, mockup / lifestyle / marketplace images, DNA Lean, Smart
Creative Brief, Founder Intelligence, Global Loading, Auto Step Navigation.
