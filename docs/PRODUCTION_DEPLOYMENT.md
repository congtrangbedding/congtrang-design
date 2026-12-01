# Production Deployment (Phase 05)

## Architecture (unchanged, simple)

Next.js 16 app (server actions + route handlers) on a Node.js host · Supabase SUPPER-APP (PostgreSQL, Auth, Storage,
ref `pxgtkyzdrmbgqwpcxhox`) · OpenAI / Gemini via server-side keys (optional) · Manual provider. No Redis, queues,
workers, Kubernetes or microservices. Nothing depends on the founder's computer except admin scripts (backups,
member provisioning) which are run on demand.

## Current hosting (verified 2026-12-01)

- `https://congtrang-design.vercel.app` (Vercel, deploys from GitHub `main`) — `/api/health` ok for Phases 02–04.
  Phase 05 code is not yet deployed and the Phase 05 migration is not yet applied (see SUPABASE_DEPLOYMENT.md).
- Vercel plan: not verified from this repository. **Vercel's Terms (Hobby): "You shall only use the Services under a
  Hobby plan for your personal or non-commercial use."** An internal business tool needs a Pro (or other commercial)
  plan: founder decision; nothing is purchased automatically.

## Hosting constraints (official docs, read 2026-12-01)

| Constraint | Vercel Functions (Node.js, Fluid compute) | Impact |
|---|---|---|
| Max duration | Hobby 300 s; Pro default 300 s, max 800 s | image generation steps run one bounded step per request (≤ concurrency 2); a single provider call must finish within the limit |
| Request body | 4.5 MB | server-action uploads above ~4.5 MB fail on Vercel (local/Node host allows 32 MB): upload smaller files or use a Node host |
| Response body | 4.5 MB (except streamed) | ZIP limit default 4 MB; production derivatives larger than that cannot be downloaded on Vercel; originals use signed URLs (no limit) |
| Memory | 2 GB (Pro up to 4 GB) | Sharp processing of ≤ 40 MP images fits |
| After response | no background execution | generation/loops are browser-driven; closing the page stops them; nothing runs in the background |
| Disk | ephemeral | `.homies-recovery` copies do not survive; an upload failure after a paid call may be unrecoverable (reported, never re-billed) |

Supabase Free (supabase.com/pricing): 500 MB database, 1 GB storage, 50 MB max upload, paused after 1 week of
inactivity, no automatic backups. The app's storage quota warnings (70/85/95 %) use the configured quota (default 1024 MB).

**Recommended execution environment for paid AI generation:** a commercial plan with ≥ 300 s function duration (Vercel
Pro) or a small always-on Node.js server (`pnpm build && pnpm start`) for no body-size limit and a persistent disk.

## Environment

Template: `.env.production.example`. Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
Optional: `OPENAI_API_KEY`, `GEMINI_API_KEY`, `MAX_UPLOAD_MB`, `HOMIES_RECOVERY_DIR`. Never set `SUPABASE_SECRET_KEY`
on the host. `NEXT_PUBLIC_*` are build-time: redeploy after changes. Development uses `.env.local` (cloud) and
`.env.supabase-local` (local stack); tests refuse non-local hosts.

## Commands (actual scripts)

| Purpose | Command |
|---|---|
| Install / build / start | `pnpm install` · `pnpm build` · `pnpm start` (port 3000) |
| Health | `GET /api/health` (public, booleans only: database, product lines, RLS, phase02–05, private buckets) |
| Cloud checks | `pnpm supabase:check` · `pnpm build && pnpm supabase:smoke-cloud --confirm-cloud` |
| Migrations | `pnpm backup:cloud` → `pnpm exec supabase db push --remote --dry-run` → push (founder approval) |
| Members | `pnpm supabase:add-member <email> --role FOUNDER|EDITOR|VIEWER` · `pnpm supabase:set-password <email>` |

## Domain, HTTPS, auth redirects

Vercel serves HTTPS (HSTS observed). Custom domain: add it in Vercel → Domains, then create the DNS record shown there
(**founder action; DNS is never changed automatically**). Then set Supabase → Authentication → URL Configuration →
Site URL to the production URL (currently `http://localhost:3000`; password login does not depend on it, but email
links would).

## Deployment checklist

1. Backup (`pnpm backup:cloud`), dry-run, push migrations, `pnpm supabase:check` all PASS.
2. Hosting env variables set for Production (publishable key, URL; AI keys only if used). Redeploy.
3. `/api/health` = ok with `phase05: ok`; sign in; open Kho Artwork; Cài đặt → Trạng thái vận hành.
4. `pnpm supabase:smoke-cloud --confirm-cloud` (non-destructive).
5. Sign-up stays OFF (Authentication settings).

## Rollback

Code: Vercel → Deployments → promote the previous deployment (or `git revert` + push). Database migrations are
additive: older code keeps working with the new schema (Phase 05 tables are ignored by Phase 04 code). Never reset or
drop the cloud database; restore only per BACKUP_AND_RESTORE.md into a new project.
