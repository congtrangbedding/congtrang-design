# Phase Status

| Phase | Name | Status | Checkpoint |
|---|---|---|---|
| 00 | Documentation & architecture | ✅ Complete (2026-11-30) | `1cbfba8` |
| 01 | Foundation & HOMIES Knowledge | ✅ Complete (local Prisma build) | `86dab14` |
| 01b | Supabase architecture update | ✅ Code complete and verified on a **local** Supabase stack. ⏳ Live hosted connection pending the founder's credentials | see `git log` ("feat: phase 01 supabase …") |
| 02 | AI Creative Director | Not started. Awaiting explicit go-ahead. | — |
| 03 | Premium Artwork Engine | Not started | — |
| 04 | Quality Control & Approval | Not started | — |
| 05 | Master Artwork Library & Release | Not started | — |

## Phase 01b: Supabase architecture update (2026-11-30)

### Decision
Data access moved from Prisma to the Supabase SDK so that RLS protects every query the app makes
and the app needs no database password (rationale: docs/ARCHITECTURE.md §1.1). Prisma files are
archived in `legacy/` (not deleted); the local Docker database `homies-db` is untouched.

### Delivered
- **Supabase clients:** `@supabase/supabase-js` 2.119 + `@supabase/ssr` 0.12; cookie-bound server
  client; `src/proxy.ts` session refresh + login redirect; `requireMember()` in every page/action.
- **Auth:** email/password login page (`/dang-nhap`), logout, no sign-up UI, public sign-up disabled
  (local config; hosted = dashboard setting, see setup guide), non-members refused.
- **SQL migrations** (`supabase/migrations/`):
  0 schema (identical to the Phase 01 SQL) · 1 security (AppMember allowlist, RLS on all 8 tables,
  history-protection triggers, atomic write functions, parameterised search, stats) ·
  2 storage (private buckets + policies + health function) · 3 idempotent seed.
- **Preserved:** six product lines, HM-EXP-0001 (founder 100/100 VERY_HIGH, verbatim comment,
  10 signals), the independent AI_HISTORICAL row (94/90/92), HM-GOLDEN-SEASONAL-001 (AWAITING_UPLOAD),
  default settings, all UI pages/components, validation, and behaviour of all earlier tests.
- **Storage:** private `homies-references` (originals byte-for-byte, ≤ 30 MB, PNG/JPEG/WebP) and
  `homies-previews` (Sharp WebP 640 px + 1600 px). Write-once (no update policy, upsert off);
  referenced files undeletable; signed URLs only; storage usage vs 1 GB shown on Tổng quan.
- **Checks:** `/api/health` (public booleans/counts); `pnpm supabase:check` (env, migrations,
  6 lines, RLS, private buckets, anon blocked, member exists, seed present; flags a secret key in a
  NEXT_PUBLIC variable; never prints values).
- **Admin scripts:** `supabase:add-member`, `legacy:migrate` (dry-run default, idempotent,
  checksum-verified, never overwrites).
- **Env:** `.env.example` rewritten; `.gitignore` covers `.env.local`, `.env.supabase-local`,
  Playwright auth state, Supabase temp files.
- **Docs:** new docs/SUPABASE_SETUP.md; CLAUDE.md, README, ARCHITECTURE, ROADMAP, SCOPE updated.

### Verification (2026-11-30, local Supabase stack via Docker)
| Check | Result |
|---|---|
| `pnpm lint` | ✅ 0 errors, 0 warnings |
| `pnpm typecheck` | ✅ pass |
| `pnpm test` (Vitest, local Supabase) | ✅ 9 files, 97 tests passed (incl. 19 RLS/storage security tests) |
| Security mutation check (RLS disabled on one table) | ✅ security suite failed as expected, then passed after restore |
| `pnpm build` with **no** Supabase env | ✅ builds; runtime shows "chưa được cấu hình", health 503 |
| `pnpm test:e2e` (production build, local Supabase) | ✅ 14 tests passed (incl. login, logout, non-member refusal) |
| All 4 migrations via `supabase db reset` | ✅ applied cleanly |
| `pnpm supabase:check` (local) | ✅ all pass except "member exists" before a member was added (expected) |
| `legacy:migrate` dry run on real `homies-db` | ✅ only seed data found; nothing duplicated |
| `legacy:migrate --apply` on fixture DB + re-run | ✅ image, evaluation, 3-version rule copied; re-run: nothing to migrate |

### NOT verified (requires the founder)
- **Live connection to the hosted Supabase project**: no credentials configured. Not claimed.
- Hosted dashboard settings (sign-up OFF, Site URL), applied by the founder per the setup guide.
- Hosted Supabase Storage behaviour beyond what the local stack reproduces.

### Known limitations
1. **Hosted sign-up setting is manual.** It cannot be set by a migration; the setup guide covers it.
   The AppMember allowlist still blocks data access if it is left on.
2. **Upload size on serverless hosts.** Uploads go through a server action (≤ 32 MB). Hosts with
   small request limits (e.g. Vercel ≈ 4.5 MB) would need direct-to-storage signed uploads. To be
   decided with the hosting choice (Phase 05). Local and Node-server hosting are unaffected.
3. **Supabase Free:** pauses after 7 days of inactivity; 1 GB storage; no automatic backups
   (manual procedure documented).
4. Orphaned storage objects are possible only if a rollback delete itself fails after a failed DB
   write (rare); they are unreferenced and harmless.
5. Earlier limitations still apply: UI prototype not provided; product-line Vietnamese names need
   confirmation; HM-EXP-0001 image awaiting upload; rubric versions deferred to Phase 02;
   reference metadata edits are not versioned.

## Phase 02 readiness
Not started. Recommended first: complete docs/SUPABASE_SETUP.md, upload the genuine
"Dê mang lộc về" image, and confirm `pnpm supabase:check` passes against the hosted project.
