# Development Roadmap: Five-Phase Lean Premium

Rules: one phase at a time; never start the next phase automatically. Every phase
ends with lint → typecheck → tests → build → documented limitations → Git checkpoint.

## PHASE 01: Foundation & HOMIES Knowledge

Scope:
- Scaffold Next.js App Router + TS strict + Tailwind + shadcn/ui, pnpm scripts,
  ESLint, Vitest, Playwright
- `docker-compose.yml` (PostgreSQL 16 only), Prisma schema + migrations, Zod env config
- `.env.example`, `.gitignore` covering `.env*` and `storage/`
- App shell: forest-green sidebar with exactly six nav items, Vietnamese UI,
  placeholder pages for modules not yet built
- `StorageAdapter` (local private, write-once, safe keys) + private image route
- Upload validation (type via magic bytes, size, dimensions) with Sharp
- Bộ nhớ HOMIES: reference library CRUD (positive/negative, style, tags, collection DNA),
  founder evaluations, AI evaluations stored separately, Golden References,
  expert rules (PROPOSED/CONFIRMED/REJECTED with approval), rubric versions
- Seed: HM-EXP-0001, collection "Tết Đinh Mùi 2027", Golden Reference code
  HM-GOLDEN-SEASONAL-001, Seasonal Rubric v0.1, proposed rules — **without an image**;
  user attaches the original image through the UI
- Tổng quan: real counts only; budget display from settings (usage 0 until Phase 03)
- Cài đặt (base): monthly budget, operation limit, upload limits

Exit criteria: lint/typecheck/tests/build pass; upload security tests pass;
evaluation immutability tests pass; E2E: navigate six items, upload reference,
record founder evaluation, confirm a proposed rule.

## PHASE 02: AI Creative Director

- `TextProvider` interface: mock, OpenAI, Gemini (real only when keys configured)
- Design project form: product line, theme, exact Vietnamese text, product type, requirements
- Metadata retrieval of references, Golden References and confirmed rules
- Concept development → Master Design Brief (versioned) → image prompt (editable)
- QC Layer 01 (Input Control)
- Text-call cost estimation through configurable pricing

## PHASE 03: Premium Artwork Engine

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
- Basic access control before shared deployment
- Backup/restore procedure (database + storage) documented and tested
- Release checklist, final documentation, known limitations

## Future (not V1.0)

Object storage migration, sales-data integration, vector retrieval, further rubric
calibration from real sales outcomes.
