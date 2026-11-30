# HOMIES AI Design Studio V1.0 — Lean Premium

Internal application for HOMIES to develop a small number of distinctive,
commercially attractive **Master Artworks** for home-textile products, guided by
the founder's expert knowledge and finished by human approval.

> **Status:** Documentation only. No application code yet.
> Next: PHASE 01 — Foundation & HOMIES Knowledge. See `docs/PHASE_STATUS.md`.

## Modules

| # | Module | Navigation |
|---|--------|-----------|
| 01 | HOMIES Knowledge | Bộ nhớ HOMIES |
| 02 | AI Creative Director | Phát triển ý tưởng |
| 03 | Premium Artwork Studio | Artwork Studio |
| 04 | Master Artwork Library | Kho Artwork |
| — | Dashboard / Settings | Tổng quan / Cài đặt |

## Targets (acceptance targets, not guaranteed AI outcomes)

- 10–20 approved Master Artworks per month
- Founder quality score 95–100 / 100
- Additional AI spend 1,000,000–2,000,000 VND / month (default budget 2,000,000 VND)
- Zero known technical defects in approved artwork

## Stack

Next.js App Router · TypeScript (strict) · Tailwind CSS · shadcn/ui · PostgreSQL ·
Prisma · Zod · Sharp · Vitest · Playwright · pnpm.

## Local setup (from Phase 01)

Prerequisites: Node.js ≥ 20, pnpm ≥ 9, PostgreSQL 16 (local install or Docker).

```bash
pnpm install
cp .env.example .env        # fill in DATABASE_URL; AI keys are optional
docker compose up -d db     # if using Docker for PostgreSQL
pnpm db:migrate
pnpm db:seed
pnpm dev                    # http://localhost:3000 — local only
```

AI provider keys (`OPENAI_API_KEY`, `GEMINI_API_KEY`) are optional. Without them
only the **Manual** provider is available and no paid calls can happen.

## Security notes

- Never commit `.env` or any key. Images are stored privately under `storage/`
  (git-ignored) and served only through authenticated app routes.
- Do not expose the development server to the public internet.
- Back up both the database and the `storage/` directory.

## Documentation

- [CLAUDE.md](CLAUDE.md): working rules for AI and engineers
- [docs/PROJECT_SCOPE.md](docs/PROJECT_SCOPE.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/UI_STANDARD.md](docs/UI_STANDARD.md)
- [docs/FOUNDER_KNOWLEDGE.md](docs/FOUNDER_KNOWLEDGE.md)
- [docs/QUALITY_STANDARD.md](docs/QUALITY_STANDARD.md)
- [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)
- [docs/PHASE_STATUS.md](docs/PHASE_STATUS.md)
