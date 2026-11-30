# HOMIES AI Design Studio V1.0 — Lean Premium

Internal application for HOMIES to develop a small number of distinctive,
commercially attractive **Master Artworks** for home-textile products, guided by
the founder's expert knowledge and finished by human approval.

> **Status:** Phase 01 (Foundation & HOMIES Knowledge) complete.
> Next: Phase 02 (AI Creative Director). Not started. See `docs/PHASE_STATUS.md`.

## Modules

| # | Module | Navigation | Status |
|---|--------|-----------|--------|
| — | Dashboard | Tổng quan | ✅ Phase 01 |
| 01 | HOMIES Knowledge | Bộ nhớ HOMIES | ✅ Phase 01 |
| 02 | AI Creative Director | Phát triển ý tưởng | Not implemented (Phase 02) |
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
PostgreSQL 16 · Prisma 7 · Zod 4 · Sharp · Vitest · Playwright · pnpm.

## Local setup

Prerequisites: Node.js ≥ 20.19 (tested on 26), pnpm ≥ 10, Docker Desktop (or a local PostgreSQL 16).

```bash
pnpm install
cp .env.example .env        # defaults work with the bundled docker compose
pnpm db:up                  # PostgreSQL on 127.0.0.1:5433
pnpm db:migrate             # apply migrations
pnpm db:seed                # idempotent seed
pnpm dev                    # http://127.0.0.1:3000
```

Production-mode run: `pnpm build && pnpm start` (also bound to 127.0.0.1:3000).
Health check: `GET http://127.0.0.1:3000/api/health`.

### Verification

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm test:e2e
```

Tests use a separate database (`homies_test`, created automatically) and never call paid APIs.
First E2E run on a new machine: `pnpm exec playwright install chromium`.

## Security notes

- Never commit `.env` or any key. Phase 01 uses no AI keys.
- Original images are stored under `storage/` (git-ignored, outside `public/`), write-once,
  and served only through `/api/images/<id>`. File names are server-generated.
- **No user authentication yet** (planned before any shared deployment). The app binds to
  127.0.0.1 only. Do not expose it to a network or the internet.
- Back up both the database (`docker exec homies-db pg_dump -U homies homies > backup.sql`)
  and the `storage/` directory.

## Documentation

- [CLAUDE.md](CLAUDE.md): working rules for AI and engineers
- [docs/PROJECT_SCOPE.md](docs/PROJECT_SCOPE.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/UI_STANDARD.md](docs/UI_STANDARD.md)
- [docs/FOUNDER_KNOWLEDGE.md](docs/FOUNDER_KNOWLEDGE.md)
- [docs/QUALITY_STANDARD.md](docs/QUALITY_STANDARD.md)
- [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)
- [docs/PHASE_STATUS.md](docs/PHASE_STATUS.md)
