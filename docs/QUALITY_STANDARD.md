# Quality Standard — HOMIES Master Artwork

Target: zero known technical defects in approved artwork. Founder quality target
95–100 / 100 (acceptance target, not a guaranteed AI outcome).

## 1. Artwork rules

- Brand **HOMIES**; small "HOMIES" text at bottom right
- Default aspect ratio 3:2; reference size 60 × 40 cm
- Flat artwork: no mockup, no perspective scene, no watermark
- Exact Vietnamese text with correct diacritics (compared after Unicode NFC normalisation)
- No added brand slogan or decorative symbols beyond the brief
- Independent text layers for personalised artwork where appropriate
- Preserve artistic typography where possible
- Supplier print specifications configurable; "print-ready" only after that validation passes

## 2. Five-layer quality control

| Layer | Name | Checks | Phase |
|---|---|---|---|
| 01 | Input Control | Exact text present and normalised, dimensions/aspect ratio, brief complete, references exist, design identifiers valid and unique | 02 |
| 02 | Generation Control | Each artwork generated independently; expected vs actual output count tracked; failures recorded, not hidden | 03 |
| 03 | AI Cross Check | Visual quality, text correctness, style, brand consistency, obvious artifacts (extra fingers, garbled glyphs, watermark, mockup) | 04 |
| 04 | Smart Refinement | Correct specific errors; new version each time; earlier versions preserved; no destructive overwrite | 04 |
| 05 | Final Quality Gate | Actual file dimensions (Sharp), exact Vietnamese text, HOMIES signature, human visual confirmation, explicit approval | 04 |

Phase 02 implementation of Layer 01 (Input Control):
- Exact texts: NFC-normalised, mojibake/control characters rejected, one text per required artwork (form + DB check).
- Artwork count must match the product type (DB check); dimensions > 0; ratio format `W:H`.
- Exact text is injected from the project into every concept, brief artwork plan and prompt; AI output can never alter it.
- Briefs must contain exactly one plan per required artwork (code + SQL check); prompts need an approved brief.
- Design identifiers: `HM-PRJ-NNNN`, artwork design codes `HM-PRJ-NNNN-A01…`.

Gate rules:
- **Technical QC failures are blocked** from the approved library.
- **A high AI score never bypasses QC.**
- A founder may approve despite a lower AI aesthetic score, provided technical gates pass.
- Checks that AI cannot verify reliably (e.g. exact diacritics in rendered text) require
  explicit human confirmation and are recorded as such.

## 3. Quality loop

1. Analyse the candidate.
2. Compare against relevant Golden References.
3. Identify specific weaknesses.
4. Propose targeted corrections.
5. Generate a new version.
6. Re-evaluate the **actual** new image.
7. Compare with the previous version.
8. Preserve the best version (by evaluation, with human override).
9. Stop at budget or retry limit.
10. Request human approval.

Never assume refinement increases quality. Each version is evaluated on its own.
Every step is user-triggered or bounded by server-side limits; no unbounded loops.

## 4. Generation volume

- Default 2–3 initial candidates; Premium projects 4–6.
- Early stopping whenever a suitable candidate exists.
- Default limit 12 image operations (generation + refinement) per project, server-enforced.
- Compare actual candidate images. Never assign fabricated AI scores.

## 5. Evaluation integrity

- AI evaluations and founder evaluations are stored separately and immutably.
- Rubric version is recorded with each evaluation.
- Missing data shows as missing.

## 6. Approved artwork integrity

- Approved versions are immutable (DB and storage write-once).
- Original files preserved byte-for-byte with SHA-256 checksum.
- Approval record: who, when, which version, QC results snapshot.

## 7. As implemented in Phase 04

The five layers map to: deterministic technical QC (layer 1), Vietnamese text + HOMIES brand checks with mandatory
human confirmation (layer 2), independent AI evaluation and optional cross-check (layer 3), founder evaluation
(layer 4) and the server-enforced final gate with version-specific approval (layer 5). NOT_CHECKED is never PASS; a
high AI score never bypasses a technical failure; approval below the target requires a recorded reason; print
validation stays PENDING. See HOMIES_QUALITY_CONTROL.md and APPROVAL_WORKFLOW.md.

## 8. Phase 05: approved artwork and print validation

Approved originals are never overwritten, re-encoded or deleted by the app; a design change is a new version that must
pass QC and founder approval again, after which the same Master Artwork code points to it (previous approval kept,
REVOKED). Print statuses: `DIGITAL_QC_PASSED` (approval) → `PRINT_SPEC_CHECKED` (automatic comparison with a configured
supplier spec) → `PRINT_SAMPLE_PENDING` → `PRINT_SAMPLE_APPROVED` (founder confirms a physical sample with written
evidence). Only the last one means the print was validated.
