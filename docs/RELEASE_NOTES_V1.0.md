# Release Notes — HOMIES AI Design Studio

## V1.0.1-rc.1 — HOMIES Artwork DNA Analyzer

Extension of Bộ nhớ HOMIES (no new navigation item): measured image facts and palette, AI / manual Visual DNA proposals,
Smart Tag Engine, field-by-field founder confirmation, immutable analysis history, batch analysis of stored references,
confirmed DNA in retrieval. Migration `20261205090000_v101_artwork_dna.sql` (additive). See docs/ARTWORK_DNA_ANALYZER.md.

| Gate | Status |
|---|---|
| DEVELOPMENT_COMPLETE | ✅ lint, typecheck, Vitest 308, Playwright 22, build |
| CLOUD_VERIFIED | ⏳ V1.0.1 migration not yet applied to SUPPER-APP (founder approval needed) |
| AI_PRODUCTION_READY (DNA) | ⏳ no live OpenAI/Gemini DNA call verified |

---

## V1.0.0-rc.1

Release candidate (not the final v1.0.0). Lean Premium, six navigation items, Supabase SUPPER-APP.

## Included

- Phase 01 — HOMIES Knowledge: references, private originals, founder evaluations, expert rules (versioned).
- Phase 02 — AI Creative Director: projects, knowledge retrieval, concepts, Master Design Brief, prompts.
- Phase 03 — Premium Artwork Engine: Manual / Mock / OpenAI / Gemini image generation, versions, text layer, signature.
- Phase 04 — Quality Control & Approval: technical QC, human checks, AI evaluation, founder evaluation, final gate.
- Phase 05 — Master Artwork Library & Release: Kho Artwork (stable codes, collections, filters, detail, history),
  print specifications and print-status workflow, exports (original / preview / production / package / handover
  manifest), roles FOUNDER / EDITOR / VIEWER, dashboard metrics, operational status, backup + restore drill scripts,
  security headers, deployment and user documentation.

## Release status (do not collapse)

| Gate | Status |
|---|---|
| DEVELOPMENT_COMPLETE | ✅ lint, typecheck, Vitest 279, Playwright 21, build |
| CLOUD_VERIFIED | ✅ Phases 01–05 migrations, auth, RLS, storage verified on SUPPER-APP (2026-12-01) |
| MANUAL_PRODUCTION_READY | ⏳ needs UAT section A on production |
| AI_PRODUCTION_READY | ⏳ no live OpenAI/Gemini call verified; hosting plan for commercial use not confirmed |
| BUSINESS_VALIDATED | ⏳ needs real founder evaluations (UAT section B) |

## Known limitations

See docs/PHASE_STATUS.md (Phase 05) and SECURITY_RELEASE_REVIEW.md.
