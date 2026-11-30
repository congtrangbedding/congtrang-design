# Supabase Deployment: SUPPER-APP

The founder's existing Supabase project (display name **SUPPER-APP**) hosts HOMIES. Do not create another
project. The display name is not the database name or project ref; the app only uses the URL and keys in `.env.local`.

## Current state (verified 2026-12-01, read-only)

| Check | Result |
|---|---|
| Connection with configured URL + publishable key | ✅ reachable |
| Secret key accepted (admin API) | ✅ |
| `public` schema exposed via Data API | **empty**: no tables, no functions |
| Storage buckets | **none** |
| Auth users | **0** |
| Other applications' tables in exposed schemas | none found (non-exposed schemas cannot be inspected with these keys) |

**Blocker:** the HOMIES migrations have **not** been applied to SUPPER-APP yet. Applying them needs database-level
access (Supabase CLI login + database password, or the Dashboard SQL Editor). The publishable/secret API keys
cannot run DDL, so this was not done automatically.

## Migrations (apply in this order; all additive)

| File | Content |
|---|---|
| `20261130120000_phase01_schema.sql` | Phase 01 tables |
| `20261130120100_phase01_supabase_security.sql` | AppMember, RLS, triggers, functions |
| `20261130120200_phase01_storage.sql` | private buckets, storage policies, health |
| `20261130120300_phase01_seed.sql` | product lines, settings, HM-EXP-0001, HM-GOLDEN-SEASONAL-001 |
| `20261201090000_phase02_creative_director.sql` | Phase 02 tables, RLS, budget + workflow functions |
| `20261201090100_phase02_seed.sql` | Seasonal rubric v0.1, retrieval limits |

### Option A: CLI (recommended)

```bash
pnpm exec supabase login
pnpm exec supabase link --project-ref <PROJECT_REF>     # Dashboard → Project Settings → General
pnpm exec supabase db push --dry-run                    # review: must list only the 6 HOMIES files
pnpm exec supabase db push
pnpm supabase:check
```

### Option B: SQL Editor

Run each file above once, in order. Then `pnpm supabase:check`.

### Shared-project safety

- All HOMIES objects are in `public` with HOMIES-specific names (`ReferenceArtwork`, `DesignProject`, …);
  the `public` schema was empty, so there are no name collisions today.
- Migrations only create/alter HOMIES objects, and policies on `storage.objects` are limited to the two
  `homies-*` buckets. No other schema, table, user or bucket is touched.
- Run `db push --dry-run` first; if it shows anything other than the HOMIES files, stop.
- If another app later adds tables to `public`, HOMIES names remain distinct (PascalCase entity names).

## After migrations

1. Authentication → Sign In / Providers → **Allow new users to sign up: OFF**.
2. Authentication → Users → Add user (founder email, strong password, Auto Confirm).
3. `pnpm supabase:add-member <email>` (or the SQL in docs/SUPABASE_SETUP.md).
4. `pnpm supabase:check` → all PASS.
5. Upload the genuine "Dê mang lộc về" image in Bộ nhớ HOMIES.

## Hosting the web app (not part of Phase 02)

The app must not depend on the founder's computer. Any Node.js host works (env: the two `NEXT_PUBLIC_SUPABASE_*`
values, optional AI keys; never `SUPABASE_SECRET_KEY`). Set Supabase Auth → URL Configuration → Site URL to the
deployed domain. Hosts with small request-body limits (e.g. Vercel ≈ 4.5 MB) need direct-to-storage uploads for
large originals: to be decided with the hosting choice (Phase 05).

## Supabase Free limits

1 GB storage, 500 MB database, 50 MB per file, project pauses after 7 days without activity, no automatic
backups (manual procedure in docs/SUPABASE_SETUP.md).
