# Founder Knowledge — HOMIES

The founder's judgement is HOMIES' core design asset. This document defines how it
is captured, protected and reused.

## 1. Independent assessments

Each artwork may carry several **independent** assessments. None overwrites another.

| Assessment | Source | Notes |
|---|---|---|
| AI creative score | AI evaluator | Stored as produced; immutable |
| AI visual commercial score | AI evaluator | Stored as produced; immutable |
| Founder creative score | Founder | 0–100 |
| Founder commercial score | Founder | 0–100 |
| Founder confidence | Founder | `LOW` / `MEDIUM` / `HIGH` / `VERY_HIGH` |
| Founder comments | Founder | Free text, Vietnamese, stored verbatim |
| Technical QC | QC gates | `PENDING` / `PASSED` / `FAILED` |
| Actual sales validation | Manual entry, when available | `PENDING` until real data |

Rules:
- **Never overwrite an AI evaluation with the founder evaluation.** Disagreement
  between them is valuable data and must stay visible.
- Never fabricate an AI score. If an AI evaluation has not run, it shows as absent.

## 2. Expert rules lifecycle

1. Founder feedback (scores + comments) is analysed to **extract proposed rules**,
   e.g. "SEASONAL: colours must create a strong first impression".
2. New rules are stored as `PROPOSED`, linked to the source evaluation(s).
3. Founder reviews: approve → `CONFIRMED` (becomes business knowledge), or `ARCHIVED`.
4. Any edit creates a new version and returns the rule to `PROPOSED` (re-approval needed).
   Every version is kept.
5. Only `CONFIRMED` rules are injected into briefs and prompts as rules.

Phase 01: the founder creates rules manually. AI extraction (step 1) arrives in Phase 02.

Terminology: Phase 01 stores the founder's "creative score" as **aesthetic score**.

## 3. Retrieval (V1)

Relevant images and rules are retrieved by product line, tags, style and reference
metadata (collection, Golden Reference status, founder scores). No vector search or
fine-tuning in V1.0.

## 4. Golden References

A Golden Reference is a founder-endorsed exemplar for a product line, with code
format `HM-GOLDEN-<PRODUCT_LINE>-<NNN>`. Golden References are used in Module 02
(brief) and in the quality loop (comparison). The image must be the user's original
file; it is **never** generated or substituted.

## 5. Initial founder evaluation: HM-EXP-0001

| Field | Value |
|---|---|
| Evaluation ID | HM-EXP-0001 |
| Artwork | Dê mang lộc về |
| Product line | SEASONAL |
| Collection | Tết Đinh Mùi 2027 |
| AI creative score | 94 |
| AI commercial score | 90 |
| AI overall score | 92 |
| Founder creative score | 100 |
| Founder commercial score | 100 |
| Founder confidence | VERY_HIGH |
| Golden Reference | HM-GOLDEN-SEASONAL-001 |
| Sales validation | PENDING |
| Legal exclusivity verification | PENDING |
| Technical print validation | PENDING |
| Reference image | **Awaiting user upload.** Do not fabricate. |

Founder comment (verbatim):

> "màu sắc bắt mắt dễ tạo ấn tượng cho khách hàng ngay cái nhìn đầu tiên, mẫu mã độc
> quyền không dễ bị sao chép, đúng xu hướng mùa vụ sắp tới."

Positive signals:
- Strong first impression
- Eye-catching colors
- Beautiful composition
- Vietnamese market fit
- Artistic typography
- Adorable character
- Commercial message
- Seasonal relevance
- Perceived design differentiation
- Expert intuition

Candidate rules derived from this evaluation (for reference only). They were written by an
AI assistant, and AI rule extraction is Phase 02 scope, so **they are NOT seeded** in Phase 01.
The founder may enter any of them manually in *Bộ nhớ HOMIES → Quy tắc chuyên gia*, where
they start as `PROPOSED`:
1. SEASONAL: Colours must be eye-catching enough to win attention at first glance.
2. SEASONAL: The design should feel exclusive and hard to copy (perceived differentiation).
3. SEASONAL: The theme must match the upcoming seasonal trend (e.g. the zodiac year for Tết).
4. SEASONAL: An adorable central character with emotional appeal strengthens commercial pull.
5. SEASONAL: Artistic Vietnamese typography carrying a commercial/blessing message adds value.

Note: the AI scores above (94/90/92) are historical values supplied by the founder
for this evaluation; they are stored as recorded, not re-generated.

## 6. Seasonal Commercial Rubric v0.1

Proposed expert-informed weights, **not empirically trained**.

| Criterion | Weight |
|---|---|
| First impression | 20 |
| Design differentiation | 15 |
| Eye-catching colors | 15 |
| Market timing and seasonality | 15 |
| Composition | 10 |
| Vietnamese market fit | 10 |
| Artistic typography | 5 |
| Character and emotion | 5 |
| Commercial message | 5 |
| **Total** | **100** |

Rubrics are versioned and configurable per product line. Other product lines start
without a rubric until the founder defines one (no invented weights).

## 7. How founder knowledge is used by the AI Creative Director (Phase 02)

- HM-EXP-0001 / HM-GOLDEN-SEASONAL-001 is retrieved for **SEASONAL** projects (and projects in the same
  collection) only. It is not a universal standard for other product lines.
- While the original image is AWAITING_UPLOAD, the context marks it "image unavailable" and the AI is
  instructed not to describe its visual details. No substitute image is created.
- The founder comment is passed verbatim. Subjective feedback is never presented as proven sales performance
  or legal exclusivity (sales and legal validation remain PENDING).
- The Seasonal Commercial Rubric v0.1 is stored (`EvaluationRubric`, status PROPOSED) and used only for
  SEASONAL projects.
- **AI rule extraction** (Bộ nhớ HOMIES → Đề xuất quy tắc bằng AI) only creates `PROPOSED` rules with title,
  confidence, uncertainty, reasoning and verbatim supporting quotes. One-artwork evidence is capped at MEDIUM
  confidence and limited to that artwork's product line. The founder approves each rule explicitly.

## 8. Artwork evaluations and the feedback loop (Phase 04)

- Founder evaluations of generated artworks are stored per version (`FounderArtworkEvaluation`), independent of AI
  evaluations, with explicit scores (no defaults), confidence, first impression, positive signals (9 options + custom),
  negative signals, commercial rationale, recommendations and a decision.
- Bộ nhớ HOMIES → **Đánh giá artwork**: select evaluations and let AI propose rules. Proposals are PROPOSED ExpertRule
  versions with `RuleProposal.sourceArtworkEvaluationIds` and details (styles, examples, scope limitations, conflicts,
  possible duplicates). Quotes must be verbatim; a single evaluation gives at most MEDIUM confidence for its own product
  line; duplicates are flagged, never merged. The founder confirms in Quy tắc chuyên gia.
- Golden Reference promotion of an approved artwork records the founder's evaluation as the reference's FOUNDER
  evaluation. HM-GOLDEN-SEASONAL-001 and HM-EXP-0001 are unchanged; one reference is never a universal style.
- Rubrics: Seasonal v0.1 is preserved as DRAFT (PROPOSED). New versions for any product line can be drafted in Cài đặt
  (weights must total 100) and only a founder activates them; old versions are retired, never edited. Product lines
  without a rubric get no criterion scores.
- AI ↔ founder alignment: FOUNDER_ALIGNMENT.md.

## 9. Phase 05 protection

HM-EXP-0001 (Dê mang lộc về, 100/100, VERY_HIGH, original comment) and HM-GOLDEN-SEASONAL-001 (AWAITING_UPLOAD; no
replacement image) are unchanged on SUPPER-APP (verified read-only 2026-12-01). From Phase 05, only a FOUNDER can record
founder reference evaluations, confirm expert rules and change settings; EDITOR and VIEWER cannot. Backups include all
evaluations, rule versions and references (BACKUP_AND_RESTORE.md).

## 10. V1.0.1: Artwork DNA Analyzer and founder knowledge

The analyzer only proposes metadata for references; nothing becomes knowledge until a FOUNDER or EDITOR applies selected
fields (docs/ARTWORK_DNA_ANALYZER.md). It never writes founder scores or comments, expert rules, the Golden classification
or code, validation statuses or originals (enforced by `apply_reference_dna`, tested). Commercial DNA is a visual
hypothesis, kept apart from founder-confirmed commercial experience; it is not evidence of sales. Retrieval uses only
confirmed DNA fields. HM-GOLDEN-SEASONAL-001 can be analysed once its real original is uploaded; its proposed corrections
are shown for review and never applied automatically.
