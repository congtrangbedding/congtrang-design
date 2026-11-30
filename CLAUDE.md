# CLAUDE.md — HOMIES AI Design Studio V1.0 (Lean Premium)

Guidance for Claude Code (and any engineer) working in this repository.

## What this is

A lean internal tool that helps HOMIES (Vietnamese home-textile ecommerce brand)
develop a **small number of exceptional Master Artworks** (10–20 / month) for rugs
and related products. It is not a mass-generation tool. The founder's expert
judgement is the core asset; the app captures it, retrieves it, and keeps a human
in control of every approval.

Read before working: `docs/PROJECT_SCOPE.md`, `docs/ARCHITECTURE.md`,
`docs/PHASE_STATUS.md`.

## Non-negotiable rules

1. **One phase at a time.** Never start the next phase automatically. Check
   `docs/PHASE_STATUS.md` for the current phase and stop at its boundary.
2. **Never fabricate.** No invented AI scores, business metrics, reference images,
   prices or sales figures. Empty states are fine; fake data is not.
3. **Never overwrite** an original AI evaluation with a founder evaluation. Both are
   stored independently.
4. **Never overwrite artwork.** Every generation/refinement creates a new version.
   Approved versions are immutable. Originals are preserved byte-for-byte.
5. **Human final approval.** Nothing enters the Master Artwork Library without
   explicit human approval AND passing technical QC. A high AI score never bypasses QC.
6. **Inferred expert rules stay `PROPOSED`** until the founder confirms them.
7. **Cost control on the server.** Budget and per-project image-operation limits
   (default 12) are enforced server-side before any paid call. No unbounded loops.
8. **No paid API calls** without configured credentials, budget limits, and an
   explicit user action. Automated tests use mock providers only.
9. **No hardcoded provider prices.** Pricing is configuration.
10. **Never claim print-ready** without the configured supplier validation.
11. **Secrets** live in `.env` only (never committed). `.env.example` documents keys.
12. **Keep it simple.** Not allowed in V1.0: Redis, BullMQ, pgvector, vector search,
    fine-tuning, microservices, GPU infra, custom model training, enterprise admin
    modules. Ask before adding any new top-level module or navigation item.

## Stack

Next.js (App Router) · TypeScript strict · Tailwind CSS · shadcn/ui · PostgreSQL ·
Prisma · Zod · Sharp · Vitest · Playwright · pnpm · Git.
Local private image storage behind a `StorageAdapter` interface.

## UI

Vietnamese interface, desktop-first, responsive. Exactly six nav items:
Tổng quan · Bộ nhớ HOMIES · Phát triển ý tưởng · Artwork Studio · Kho Artwork · Cài đặt.
See `docs/UI_STANDARD.md`.

## Per-phase workflow (Definition of Done)

1. Inspect the repository; preserve working code.
2. Implement only the scoped requirements of the current phase.
3. `pnpm lint` → `pnpm typecheck` → `pnpm test` (+ `pnpm test:e2e` where relevant) → `pnpm build`.
4. Document limitations in `docs/PHASE_STATUS.md`.
5. Create a Git checkpoint commit after verification.
6. Stop and report.

## Commands (available from Phase 01)

```
pnpm install
pnpm dev            # local only — do not expose to the public internet
pnpm lint
pnpm typecheck
pnpm test           # Vitest
pnpm test:e2e       # Playwright
pnpm build
pnpm db:migrate     # prisma migrate dev
pnpm db:seed        # seeds HM-EXP-0001 metadata (no fabricated image)
```

## Domain vocabulary

- Product lines: `FAMILY`, `KIDS`, `LIVING_SET`, `SEASONAL`, `GIFT`, `SIGNATURE`.
- Materials: `BALI` (felt / nỉ), `CUU` (plush / lông), `SILICON` (rubber / cao su).
- Generation modes: `MANUAL`, `SINGLE`, `PREMIUM`.
- Expert rule status: `PROPOSED` → `CONFIRMED` | `REJECTED`.
- Cost status: `ESTIMATED` | `ACTUAL`.
- Validation status values: `PENDING` | `PASSED` | `FAILED`.
