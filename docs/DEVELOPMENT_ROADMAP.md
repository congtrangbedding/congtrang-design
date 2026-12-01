# Development Roadmap: Five-Phase Lean Premium

Rules: one phase at a time; never start the next phase automatically. Every phase
ends with lint → typecheck → tests → build → documented limitations → Git checkpoint.

## PHASE 01: Foundation & HOMIES Knowledge

Status: ✅ complete (2026-11-30). Delivered as specified by the Phase 01 brief:
- Next.js App Router + TS strict + Tailwind + shadcn/ui-style components, ESLint, Vitest, Playwright
- Originally: Docker PostgreSQL + Prisma 7. **Updated 2026-11-30 to Supabase** (approved by the founder):
  versioned SQL migrations, Supabase Auth (no public sign-up), RLS with an AppMember allowlist,
  private Storage buckets with Sharp WebP previews, connection checks, safe legacy-data migration
- `.env.example`, idempotent seed migration, `StorageAdapter` (Supabase private buckets), `/api/health`
- App shell with exactly six nav items; Phase 02–05 pages labelled "Chưa triển khai"
- Bộ nhớ HOMIES: reference library (upload, preview, metadata, four classifications,
  search, filters, detail), founder evaluations (append-only history), expert rules
  (create / versioned edit / approve / archive, linked to product lines and evaluations)
- Seed: six product lines, default settings, HM-EXP-0001 (founder + independent historical AI
  rows), HM-GOLDEN-SEASONAL-001 as AWAITING_UPLOAD (no image)
- Tổng quan (real counts only) and Cài đặt (budget, quality target, max image operations)

Deferred from the original Phase 01 outline:
- **Rubric versions** (incl. Seasonal Rubric v0.1): not in the Phase 01 brief's five models.
  Moved to Phase 02, where the Creative Director uses them. The rubric stays documented in
  FOUNDER_KNOWLEDGE.md.
- **Seeded proposed rules**: not seeded (AI-derived rules are Phase 02 scope).

## PHASE 02: AI Creative Director

Status: ✅ implemented and verified on a local Supabase stack (2026-12-01). Live OpenAI/Gemini and the
SUPPER-APP migrations are pending founder configuration. See docs/PHASE_STATUS.md.

- `TextProvider` interface: mock, OpenAI, Gemini (real only when keys configured)
- Design project form: product line, theme, exact Vietnamese text, product type, requirements
- Rubric versions per product line (seed Seasonal Commercial Rubric v0.1)
- Metadata retrieval of references, Golden References and confirmed rules
- Concept development → Master Design Brief (versioned) → image prompt (editable)
- QC Layer 01 (Input Control)
- Text-call cost estimation through configurable pricing

## PHASE 03: Premium Artwork Engine ✅ implemented (local); live APIs and cloud migration pending (see PHASE_STATUS)

- `ImageProvider`: manual import, OpenAI, Gemini, mock
- Modes MANUAL / SINGLE / PREMIUM; 2–3 default candidates, 4–6 premium, early stop
- Candidate and version model (parent/child, never overwrite)
- Usage ledger + server-side budget guard + 12-op project limit
- Configurable provider pricing in Cài đặt; dashboard shows recorded usage
- QC Layer 02 (Generation Control); side-by-side candidate comparison

## PHASE 04: Quality Control & Approval

- Independent AI evaluation of actual images (rubric-based, Zod-validated, no fabrication)
- Founder evaluation on candidates/versions; proposed-rule extraction from feedback
- QC Layer 03 cross-check, Layer 04 targeted refinement loop (bounded),
  Layer 05 final gate (Sharp dimensions, exact text confirmation, HOMIES signature,
  human visual confirmation)
- Approval workflow; technical failures block approval; founder may override aesthetic score
- Configurable supplier print specifications

## PHASE 05: Master Artwork Library & Release

- Immutable Master Artwork records; product-line filters, search, version view
- Export originals; Combo Image Factory handover manifest (JSON + files)
- ~~Basic access control before shared deployment~~ (delivered early in Phase 01 via Supabase Auth + RLS)
- Deployment (hosting choice; large-upload path if the host limits request bodies, e.g. Vercel 4.5 MB)
- Backup/restore procedure (database + storage) documented and tested
- Release checklist, final documentation, known limitations

## Future (not V1.0)

Object storage migration, sales-data integration, vector retrieval, further rubric
calibration from real sales outcomes.
