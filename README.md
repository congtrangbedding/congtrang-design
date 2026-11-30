# HOMIES AI Design Studio V1.0 — Lean Premium

Internal application for HOMIES to develop a small number of distinctive,
commercially attractive **Master Artworks** for home-textile products, guided by
the founder's expert knowledge and finished by human approval.

> **Status:** Phase 01 + Phase 02 (AI Creative Director) implemented and verified on a **local** Supabase stack.
> The founder's Supabase project (SUPPER-APP) is reachable but its migrations are **not applied yet**
> (see docs/SUPABASE_DEPLOYMENT.md). Live OpenAI/Gemini use is **pending** configuration.
> Next: Phase 03. Not started. See `docs/PHASE_STATUS.md`.

## Modules

| # | Module | Navigation | Status |
|---|--------|-----------|--------|
| — | Dashboard | Tổng quan | ✅ Phase 01 |
| 01 | HOMIES Knowledge | Bộ nhớ HOMIES | ✅ Phase 01 |
| 02 | AI Creative Director | Phát triển ý tưởng | ✅ Phase 02 (Mock + Manual verified; OpenAI/Gemini pending) |
| 03 | Premium Artwork Studio | Artwork Studio | Not implemented (Phases 03–04) |
| 04 | Master Artwork Library | Kho Artwork | Not implemented (Phase 05) |
| — | Settings | Cài đặt | ✅ Basic (Phase 01) |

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

Health check: `GET /api/health` (public; booleans and counts only).

### Development and verification (local Supabase in Docker)

```bash
pnpm supabase:start          # local stack + .env.supabase-local
pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e
```

Tests run only against the local stack (they refuse non-localhost URLs) and never call paid APIs.
First E2E run on a new machine: `pnpm exec playwright install chromium`.

## Environment variables

| Variable | Used by | Required |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | app | yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | app | yes |
| `SUPABASE_SECRET_KEY` | admin scripts only (never the app) | optional |
| `OPENAI_API_KEY` | server-side AI provider | optional |
| `GEMINI_API_KEY` | server-side AI provider | optional |
| `MAX_UPLOAD_MB` | upload limit (1–30) | optional |
| `LEGACY_DATABASE_URL`, `LEGACY_STORAGE_DIR` | `pnpm legacy:migrate` | optional |

AI model names and prices are configured in the app (Cài đặt), not in env.

## Security notes

- Login required for every page; **no public registration**. Access is limited to accounts in
  the `AppMember` table and enforced by Row-Level Security in the database.
- Both storage buckets are **private**; images are shown via short-lived signed URLs.
  Originals can never be overwritten or deleted by the app.
- The app uses only the publishable key. `SUPABASE_SECRET_KEY` is for admin scripts on the
  owner's computer. Never commit `.env.local`, never put the secret key in a `NEXT_PUBLIC_` variable.
- Supabase Free has no automatic backups: see the backup section of docs/SUPABASE_SETUP.md.
- The pre-Supabase local database (`homies-db`) is kept; `pnpm legacy:migrate` copies its data safely.

## Documentation

- [CLAUDE.md](CLAUDE.md): working rules for AI and engineers
- [docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md): founder setup steps
- [docs/SUPABASE_DEPLOYMENT.md](docs/SUPABASE_DEPLOYMENT.md): SUPPER-APP status and migration steps
- [docs/AI_CREATIVE_DIRECTOR.md](docs/AI_CREATIVE_DIRECTOR.md): Phase 02 workflow
- [docs/AI_PROVIDER_CONFIGURATION.md](docs/AI_PROVIDER_CONFIGURATION.md): API keys, models, prices, budget
- [docs/PROJECT_SCOPE.md](docs/PROJECT_SCOPE.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/UI_STANDARD.md](docs/UI_STANDARD.md)
- [docs/FOUNDER_KNOWLEDGE.md](docs/FOUNDER_KNOWLEDGE.md)
- [docs/QUALITY_STANDARD.md](docs/QUALITY_STANDARD.md)
- [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)
- [docs/PHASE_STATUS.md](docs/PHASE_STATUS.md)
