# HOMIES Quality Control (Phase 04)

Quality control turns artwork candidates into technical QC reports, independent AI evaluations, founder assessments,
targeted refinement recommendations and an audited, version-specific approval. Everything lives inside
**Artwork Studio → Bước 6 "Kiểm duyệt & phê duyệt"**; evaluation feedback lives in **Bộ nhớ HOMIES → Đánh giá artwork**.
The six navigation items are unchanged.

## Workflow (all steps reference one immutable `ArtworkVersion`)

1. Select an actual version (left panel). Default: the candidate "Chờ kiểm duyệt", else shortlisted, else the first.
2. The approved brief and relevant references are loaded (Phase 02 retrieval; same product line / collection / tags).
3. **Kiểm tra kỹ thuật** — deterministic checks on the real stored bytes (below).
4. **AI đánh giá** — one provider (Standard), or OpenAI + Gemini independently (Premium), or Manual import, or Mock.
5. **Kiểm tra chéo** — disagreement flagged at the configured threshold (default 8 points). No averaging.
6. **Đề xuất chỉnh sửa** — deterministic corrections first, then AI recommendations (see QUALITY_LOOP.md).
7. **Đánh giá chuyên gia** — founder scores entered explicitly (no defaults); AI scores hidden in independent mode.
8. **Duyệt Master Artwork** or return for refinement (APPROVAL_WORKFLOW.md).
9. Capture expert knowledge: AI-proposed rules from founder artwork evaluations (PROPOSED until confirmed).

QC, evaluations and approvals never transfer to another version: a new image is a new version id with no records.

## Deterministic technical QC (`src/modules/quality/technical-qc.ts`)

Statuses: `PASS`, `FAIL`, `WARNING`, `NOT_CHECKED`, `REQUIRES_HUMAN_REVIEW`. The report status is the worst item
(order PASS < WARNING < NOT_CHECKED < REQUIRES_HUMAN_REVIEW < FAIL): NOT_CHECKED is never PASS. Measured values are stored.

| Key | Check | Mandatory for approval |
|---|---|---|
| file_exists | original readable from the private bucket | yes |
| file_integrity | SHA-256 of the read bytes = stored checksum | yes |
| decode | full pixel decode (Sharp, `failOn: error`) | yes |
| mime_type / format | content type matches metadata; PNG/JPEG/WebP | yes |
| file_size | equals stored size, ≤ configured max | yes |
| dimensions | equals metadata; short side below minimum → WARNING | yes |
| aspect_ratio | deviation ≤ tolerance (default 1 %), else FAIL (never resized automatically) | yes |
| orientation | landscape / portrait / square as planned (default 3:2 landscape, 60×40 cm) | yes |
| artwork_identifier | candidate code unique (DB) and belongs to the plan's design code | yes |
| expected_count | brief plans = project artwork count | blocks if FAIL |
| brief_linkage | plan belongs to the current approved brief | yes |
| version_integrity | storage keys contain the version id; parent chain valid | yes |
| storage | WebP preview readable | yes |
| transparency | transparent pixels → WARNING | no |
| print_technical | configured printer DPI; NOT_CHECKED when not configured | blocks only if FAIL |
| exact_text | see below | human confirmation |
| homies_signature | see below | deterministic PASS or human confirmation |
| print_physical | always NOT_CHECKED (PENDING until supplier evidence, Phase 05) | no |

## Vietnamese text

Expected text = `ArtworkPlan.exactText` of the approved brief, compared after NFC normalisation (only whitespace may
differ). **Method A (text layer):** metadata of the last software-rendered layer is compared; a mismatch FAILS; a
match is still `REQUIRES_HUMAN_REVIEW` (rendering, clipping) and an AI edit / crop after the layer is flagged.
**Method B (AI-drawn text):** always `REQUIRES_HUMAN_REVIEW`; AI vision transcribes the visible text and a
character-level diff (missing, wrong letters, wrong diacritics, extra) is shown — an aid, never proof.
The gate requires the human confirmation **EXACT_TEXT = PASS**; a confirmed FAIL blocks approval. The founder can record
the actually visible text (manual correction).

## HOMIES signature

Software-rendered signature (Phase 03 `SIGNATURE` version): spelling HOMIES, default position bottom-right, height
2–5 % → PASS (other position/size → WARNING). Missing, AI-drawn, or altered afterwards → `REQUIRES_HUMAN_REVIEW`
(human SIGNATURE confirmation). Duplicate signature, overlap, slogans and watermarks are part of the mandatory human
**VISUAL_DEFECTS** confirmation. No logo or brand standard is invented.

## Collections (Combo 2/3, custom)

Each artwork is checked and approved separately. Collection approval requires an ACTIVE approval for every plan of the
brief plus the founder's consistency checklist (exact messages, character, palette, typography, decoration, brand,
variation, identity). Incomplete collections are refused by the database. Revoking one artwork revokes the collection.

## Commercial thumbnail preview

Small WebP renderings of the actual artwork (configurable sizes, default 120/200/320 px) for first impression,
readability, focal point and contrast. Not stored; not a click-through prediction; not a Shopee/TikTok cover.

## Limitations

- Exact-text and brand checks on pixels are human: no OCR guarantee.
- QC reports are inserted by the server code; a member could insert a forged report through the API (members are
  trusted; the approval trigger still re-checks every other condition from the database).
- Physical print validation is not implemented (Phase 05).
