# Approval Workflow (Phase 04)

## Review states (derived, not stored)

`GENERATED → UNDER_REVIEW → NEEDS_REFINEMENT / QC_PASSED → AWAITING_FOUNDER_APPROVAL → APPROVED / REJECTED`, computed
by `reviewState()` from the Phase 03 candidate status, the latest QC report, the latest founder decision, the gate and
active approvals. No parallel status column can drift from the evidence.

## Final quality gate — `public.approval_gate(version_id)` (SQL, SECURITY INVOKER)

The same function is shown in the UI and enforced by the `ArtworkApproval` BEFORE INSERT trigger, so a direct API
insert cannot bypass it. Blockers:

- version / brief: version exists, belongs to the current APPROVED brief; candidate not rejected/archived;
- technical: latest QC report of this version exists, its measured SHA-256 equals the stored checksum, every mandatory
  check is PASS or WARNING, no other check FAIL;
- text: `exact_text` not FAIL and the latest human EXACT_TEXT confirmation is PASS;
- signature: deterministic PASS/WARNING, or the latest human SIGNATURE confirmation is PASS; a confirmed FAIL blocks;
- visual: the latest human VISUAL_DEFECTS confirmation is PASS and newer than any AI evaluation reporting a BLOCKING
  issue;
- founder: a founder evaluation of this version exists and its latest decision is not "needs refinement" / "reject".

A high AI score never bypasses a blocker. Below the suggested target (`qualityTargetScore`, default 95) — founder score
or a real (non-mock) AI score — approval is still allowed with a recorded **override reason**. No AI score is required.

## Approval record (`ArtworkApproval`)

Founder-only (RLS `is_app_founder()` + trigger), explicit confirmation, transactional (`approve_artwork_version`, advisory
lock per artwork), idempotent (`requestKey` unique), one ACTIVE approval per artwork plan. The trigger fills identity
fields from the database: version, candidate, plan, project, brief, SHA-256, storage key, QC report, founder
evaluation, AI evaluation ids, human check ids, quality target, approver and time. `printValidation` always starts
`PENDING` (technical validation ≠ physical print validation).

Protection: approvals are never deleted; the only change is ACTIVE → REVOKED with a reason (`revoke_artwork_approval`,
founder-only); re-approval creates a new row (audit history). A candidate with an active approval cannot be rejected or
archived. Approved originals stay in place: versions are immutable and the storage policy refuses deleting any object
referenced by a version (no `homies-approved` bucket, no copy, Supabase Free friendly).

## Collections

`approve_collection` / `CollectionApproval`: all plans individually approved + consistency checklist; revoking any
artwork approval revokes the active collection approval.

## Golden Reference promotion

Explicit founder action on an **approved** version (`promote_to_golden`): a new GOLDEN_REFERENCE row with the next
golden code, `sourceArtworkVersionId`, the original re-used in the candidates bucket, small thumb/preview WebP files in
`homies-previews`, and the founder's evaluation recorded as the reference's FOUNDER evaluation (source noted). The
suggestion (≥ 95 / ≥ 95 / confidence ≥ HIGH, configurable) is informational and stored as `meetsSuggestion`; score
alone never promotes. HM-GOLDEN-SEASONAL-001 is untouched.
