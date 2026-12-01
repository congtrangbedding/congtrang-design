# Master Artwork Library (Phase 05)

**Kho Artwork** (`/kho`) lists only artwork versions with an ACTIVE Phase 04 approval. There is no second approval
workflow: the database derives library records from `ArtworkApproval` (trigger `ArtworkApproval_library`).

## Records

| Table | Content |
|---|---|
| `MasterArtwork` | one row per artwork plan: stable `code`, title/style/tags (editable, code unchanged), product line, project, brief, collection, `currentApprovalId` (pointer to the ACTIVE approval), `status` ACTIVE / REVOKED / ARCHIVED, `printStatus` |
| `MasterCollection` | combo / custom collection of one approved brief: `code` HM-CB-nnnn, name, product line, type, expected count, shared identity (from the brief's `collectionIdentity`: palette, character, typography) |
| `MasterArtworkEvent` | append-only audit: APPROVED, NEW_APPROVED_VERSION, REVOKED, METADATA_UPDATED, PRINT_STATUS, ARCHIVED, RESTORED |
| `ArtworkExportEvent` | append-only export / handover log (files with SHA-256, manifest, status, error) |

Every other library field (approved version, brief version, exact text, physical / pixel dimensions, ratio, shape,
original and preview keys, founder scores, AI evaluations, QC report, approval time and approver, checksum) is read
from the Phase 03–04 records; nothing is copied or invented. Missing data is shown as "Không có dữ liệu".

## Identifiers

`HM-FAMILY-0001`, `HM-KIDS-0001`, `HM-LIVING-0001` (LIVING_SET), `HM-SEASONAL-0001`, `HM-GIFT-0001`,
`HM-SIGNATURE-0001`; collections `HM-CB-0001`. Assigned by `private.next_identifier()` (one counter row per prefix,
`INSERT … ON CONFLICT DO UPDATE … RETURNING`: atomic under concurrent approvals; tested with 3 parallel approvals).
Unique constraints in the database; codes never change when the title changes and are never renumbered.

## Lifecycle

- First approval of a plan → new master (ACTIVE). Combo: the collection is created with the first approved artwork.
- Revocation (Bước 6) → pointer cleared, status REVOKED, reason kept; historical approvals and handovers stay.
- New design change → new version → QC → founder approval → the **same code** is re-pointed to the new approval
  (`NEW_APPROVED_VERSION`), print status restarts at DIGITAL_QC_PASSED. The previous approval stays REVOKED in history.
- Archive / restore: founder, with reason; no file is deleted; archived/revoked artwork cannot be exported officially.
- Approved originals: immutable `ArtworkVersion` rows; storage policy refuses deleting objects referenced by a version;
  no `homies-approved` bucket and no copies.

## Interface

Grid (compressed WebP previews, lazy loading) and list views; search (code, title, exact text, project, collection,
style, tags; Vietnamese NFC, case-insensitive); filters: product line (with real counts), collection, style, tag,
approval date range, minimum founder score, print status, status; sorting; 24 per page (50 in list view).
Detail page: large preview with full-screen zoom, original / preview / production downloads (founder), specifications,
exact text, founder and AI assessments, QC summary, generation source, version / approval / handover / event history,
collection membership and related artwork, links to the project (Bước 6) and the brief.

Limit: filtering is done in memory after one query (≤ 2,000 records), adequate for 10–20 approvals per month.
