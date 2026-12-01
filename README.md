# HOMIES AI Design Studio V1.0 — Lean Premium

Internal application for HOMIES to develop a small number of distinctive,
commercially attractive **Master Artworks** for home-textile products, guided by
the founder's expert knowledge and finished by human approval.

> **Status: V1.0.1-rc.1 (release candidate).** Phases 01–05 + the Artwork DNA Analyzer implemented and verified
> **locally** (Vitest 308, Playwright 22, production build). SUPPER-APP cloud runs Phases 01–05; the V1.0.1 migration
> awaits founder approval. Live OpenAI/Gemini calls are **UNVERIFIED** (no paid call made). Release gates:
> docs/RELEASE_NOTES_V1.0.md.

## Modules

| # | Module | Navigation | Status |
|---|--------|-----------|--------|
| — | Dashboard | Tổng quan | ✅ Phase 01 |
| 01 | HOMIES Knowledge | Bộ nhớ HOMIES | ✅ Phase 01 |
| 02 | AI Creative Director | Phát triển ý tưởng | ✅ Phase 02 (Mock + Manual verified; OpenAI/Gemini pending) |
| 03 | Premium Artwork Studio | Artwork Studio | ✅ Phase 03 engine + ✅ Phase 04 QC & approval (Bước 6; Manual + Mock verified; OpenAI/Gemini live unverified) |
| 04 | Master Artwork Library | Kho Artwork | ✅ Phase 05 (library, collections, exports, handover manifest) |
| — | Settings | Cài đặt | ✅ budget, providers, quality, rubrics, print specs, operational status |

## Targets (acceptance targets, not guaranteed AI outcomes)

- 10–20 approved Master Artworks per month
- Founder quality score 95–100 / 100
- Additional AI spend 1,000,000–2,000,000 VND / month (default budget 2,000,000 VND)
- Zero known technical defects in approved artwork

## Stack

Next.js 16 (App Router) · TypeScript 6 (strict) · Tailwind CSS 4 · shadcn/ui-style components ·
**Supabase** (PostgreSQL, Auth, Storage, RLS) via `@supabase/supabase-js` + `@supabase/ssr` ·
SQL migrations · Zod 4 · Sharp · Vitest · Playwright · pnpm.

## Setup

Connecting to the founder's Supabase project: follow **[docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md)**
(create project → disable sign-up → apply migrations → create founder account → `.env.local` →
`pnpm supabase:check`).

```bash
pnpm install
cp .env.example .env.local   # fill in NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
pnpm supabase:check          # all PASS?
pnpm dev                     # http://127.0.0.1:3000 → sign in
```

Health check: `GET /api/health` (public; booleans and counts only; `environment` is `CLOUD` or `LOCAL`).

### Local vs cloud

| Command | Supabase it uses | Data |
|---|---|---|
| `pnpm dev`, `pnpm build`, `pnpm start` | **SUPPER-APP cloud** (`.env.local`) | real founder data |
| `pnpm dev:local` | local Docker stack (`.env.supabase-local`) | test data, wiped by tests |
| `pnpm test`, `pnpm test:e2e` | local stack only (refuse non-localhost URLs) | wiped + re-seeded |
| `pnpm supabase:smoke-cloud --confirm-cloud` | cloud, non-destructive (see below) | leaves no trace |

The sidebar and login page show **SUPABASE CLOUD** or **LOCAL DEVELOPMENT** (no URLs or keys).
Only one `next dev` can run per folder; `pnpm test:e2e` rebuilds `.next` with the local env, so run
`pnpm build` again before `pnpm start` against the cloud.

### Development and verification (local Supabase in Docker)

```bash
pnpm supabase:start          # local stack + .env.supabase-local
pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build
```

Tests run only against the local stack (they refuse non-localhost URLs) and never call paid APIs.
First E2E run on a new machine: `pnpm exec playwright install chromium`.

### Live image provider smoke test (paid, manual, disabled by default)

`pnpm smoke:image --provider openai|gemini --model <id> --max-cost-vnd <max> --confirm-paid`: exactly one request,
saves the image and metadata to `backups/live-smoke/`. Never run by the test suites. See docs/IMAGE_PROVIDER_SETUP.md.

### Cloud smoke test (non-destructive)

`pnpm build && pnpm supabase:smoke-cloud --confirm-cloud` (needs `SUPABASE_SECRET_KEY` and a linked Supabase CLI).
It uses two temporary users (random passwords, never printed), a probe file under `smoke-test/`, and runs the Phase 02
workflow inside a transaction that is always rolled back; it then deletes what it created and verifies the cloud data
is identical to before. It never calls a paid AI API.

## Environment variables

| Variable | Used by | Required |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | app | yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | app | yes |
| `SUPABASE_SECRET_KEY` | admin scripts only (never the app) | optional |
| `OPENAI_API_KEY` | server-side AI provider | optional |
| `GEMINI_API_KEY` | server-side AI provider | optional |
| `MAX_UPLOAD_MB` | upload limit (1–30) | optional |
| `HOMIES_RECOVERY_DIR` | local safety copies of paid images whose upload failed (default `.homies-recovery/`) | optional |
| `LEGACY_DATABASE_URL`, `LEGACY_STORAGE_DIR` | `pnpm legacy:migrate` | optional |

AI model names and prices are configured in the app (Cài đặt), not in env.

## Security notes

- Login required for every page; **no public registration**. Access is limited to accounts in
  the `AppMember` table and enforced by Row-Level Security in the database.
- Both storage buckets are **private**; images are shown via short-lived signed URLs.
  Originals can never be overwritten or deleted by the app.
- The app uses only the publishable key. `SUPABASE_SECRET_KEY` is for admin scripts on the
  owner's computer. Never commit `.env.local`, never put the secret key in a `NEXT_PUBLIC_` variable.
- Supabase Free has no automatic backups: see "Backup and recovery" in docs/SUPABASE_DEPLOYMENT.md.
  Local backups go to `backups/` (git-ignored; contains founder data, keep it private).
- The pre-Supabase local database (`homies-db`) is kept; `pnpm legacy:migrate` copies its data safely.

## Documentation

- [CLAUDE.md](CLAUDE.md): working rules for AI and engineers
- [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md): founder setup steps
- [docs/SUPABASE_DEPLOYMENT.md](docs/SUPABASE_DEPLOYMENT.md): SUPPER-APP cloud state, migrations, founder account, backup and recovery
- [docs/AI_CREATIVE_DIRECTOR.md](docs/AI_CREATIVE_DIRECTOR.md): Phase 02 workflow
- [docs/AI_PROVIDER_CONFIGURATION.md](docs/AI_PROVIDER_CONFIGURATION.md): API keys, models, prices, budget
- [docs/PREMIUM_ARTWORK_ENGINE.md](docs/PREMIUM_ARTWORK_ENGINE.md): Phase 03 workflow, modes, jobs, typography, recovery
- [docs/IMAGE_PROVIDER_SETUP.md](docs/IMAGE_PROVIDER_SETUP.md): OpenAI/Gemini image models, capabilities, prices, live smoke test
- [docs/ARTWORK_VERSIONING.md](docs/ARTWORK_VERSIONING.md): candidates, versions, lineage, decisions
- [docs/AI_BUDGET_CONTROL.md](docs/AI_BUDGET_CONTROL.md): shared monthly budget, reservations, reconciliation
- [docs/STORAGE_MANAGEMENT.md](docs/STORAGE_MANAGEMENT.md): buckets, quota, backups, recovery copies
- [docs/MASTER_ARTWORK_LIBRARY.md](docs/MASTER_ARTWORK_LIBRARY.md), [docs/ARTWORK_EXPORT_STANDARD.md](docs/ARTWORK_EXPORT_STANDARD.md), [docs/COMBO_IMAGE_FACTORY_HANDOVER.md](docs/COMBO_IMAGE_FACTORY_HANDOVER.md): Phase 05 library and exports
- [docs/PRODUCTION_DEPLOYMENT.md](docs/PRODUCTION_DEPLOYMENT.md), [docs/BACKUP_AND_RESTORE.md](docs/BACKUP_AND_RESTORE.md), [docs/SECURITY_RELEASE_REVIEW.md](docs/SECURITY_RELEASE_REVIEW.md): operations
- [docs/ARTWORK_DNA_ANALYZER.md](docs/ARTWORK_DNA_ANALYZER.md), [docs/HOMIES_TAG_STANDARD.md](docs/HOMIES_TAG_STANDARD.md): V1.0.1 reference DNA analysis and tags
- [docs/USER_GUIDE_VI.md](docs/USER_GUIDE_VI.md), [docs/UAT_CHECKLIST.md](docs/UAT_CHECKLIST.md), [docs/RELEASE_NOTES_V1.0.md](docs/RELEASE_NOTES_V1.0.md)
- [docs/HOMIES_QUALITY_CONTROL.md](docs/HOMIES_QUALITY_CONTROL.md): Phase 04 workflow, technical QC, text and brand checks, collections
- [docs/AI_VISUAL_EVALUATION.md](docs/AI_VISUAL_EVALUATION.md): vision providers, independent evaluation, cross-check
- [docs/APPROVAL_WORKFLOW.md](docs/APPROVAL_WORKFLOW.md): final gate, approval, revocation, Golden Reference promotion
- [docs/QUALITY_LOOP.md](docs/QUALITY_LOOP.md): recommendations and the bounded refinement loop
- [docs/FOUNDER_ALIGNMENT.md](docs/FOUNDER_ALIGNMENT.md): AI ↔ founder alignment metrics
- [docs/PROJECT_SCOPE.md](docs/PROJECT_SCOPE.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/UI_STANDARD.md](docs/UI_STANDARD.md)
- [docs/FOUNDER_KNOWLEDGE.md](docs/FOUNDER_KNOWLEDGE.md)
- [docs/QUALITY_STANDARD.md](docs/QUALITY_STANDARD.md)
- [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)
- [docs/PHASE_STATUS.md](docs/PHASE_STATUS.md)
