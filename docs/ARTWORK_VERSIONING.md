# Artwork Versioning

## Identifiers

| Object | Identifier | Example |
|---|---|---|
| Artwork plan (from Phase 02) | `<project code>-A<nn>` | `HM-PRJ-0001-A02` |
| Candidate | `<plan code>-C<nn>` (per plan, assigned by the database) | `HM-PRJ-0001-A02-C03` |
| Version | UUID + `versionNumber` (1, 2, 3 … per candidate) | v3 |
| Storage | `homies-candidates/{project}/{plan}/{version}/original.{png,jpg,webp}` and `…/preview.webp` | |

## Version kinds

| Kind | Source | Cost |
|---|---|---|
| `GENERATED` | OpenAI / Gemini / Mock generation (v1 of a candidate) | reserved + actual from usage |
| `MANUAL_IMPORT` | uploaded from ChatGPT / Gemini / other (v1) | 0 VND API |
| `PROVIDER_EDIT` | refinement through a provider edit | reserved + actual |
| `MANUAL_REVISION` | externally edited image + the instructions used | 0 VND API |
| `TEXT_LAYER` | exact Vietnamese text rendered by the server | 0 |
| `SIGNATURE` | HOMIES signature rendered by the server | 0 |
| `CROP_PAD` | founder-controlled crop or padding to the target ratio | 0 |

## Rules (enforced in the database)

- Versions, technical checks, selection events and confirmations are **immutable** (no update, no delete, for any role).
- v1 has no parent. Every later version has a parent in the same candidate (`parentVersionId`), which gives the lineage.
- Objects are write-once (`upsert: false`, no update policy). A stored object referenced by a version cannot be deleted.
- Selecting an older version (`SELECT_VERSION`) only moves the candidate's `currentVersionId`. Newer versions remain.
- Refinement requests store the instructions, the base version, the method and the result version.
- A signature cannot be applied twice in one lineage.
- Changing the current version while a candidate is waiting for review is refused (withdraw first).
- Only one candidate per artwork plan can be `SELECTED_FOR_REVIEW`, and its current version must not have a FAILED
  technical check.

## Candidate states

`ACTIVE` → `SHORTLISTED` → `SELECTED_FOR_REVIEW` (Phase 04 input). `REJECTED` (reason required) → `ARCHIVED` (hidden,
**not deleted**; the original can still be downloaded) → `RESTORE` possible. Every decision is an `ArtworkSelectionEvent`
row: action, reason, version, whether the comparison was blind, who, when.

## Never assumed

- A refinement does not necessarily preserve unchanged details, nor improve quality. Compare before/after (Bước 5 →
  "So sánh trước/sau").
- No AI score exists in Phase 03; none is shown or stored.
