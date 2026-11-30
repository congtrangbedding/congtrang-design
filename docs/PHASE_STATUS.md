# Phase Status

| Phase | Name | Status | Checkpoint |
|---|---|---|---|
| 00 | Documentation & architecture | ✅ Complete (2026-11-30) | `1cbfba8` |
| 01 | Foundation & HOMIES Knowledge | ✅ Complete (local Prisma build) | `86dab14` |
| 01b | Supabase architecture update | ✅ Verified on a local Supabase stack. ⏳ SUPPER-APP: connected, migrations NOT applied | `ecd7b2f` |
| 02 | AI Creative Director | ✅ Implemented + verified locally (Mock + Manual). ⏳ Live OpenAI/Gemini and SUPPER-APP pending | see `git log` ("feat: complete phase 02 …") |
| 03 | Premium Artwork Engine | Not started | — |
| 04 | Quality Control & Approval | Not started | — |
| 05 | Master Artwork Library & Release | Not started | — |

## Phase 02: AI Creative Director (2026-12-01)

### Phase 01 verification first (on SUPPER-APP, read-only)
| Check | Result |
|---|---|
| Connection (URL + publishable key from `.env.local`) | ✅ reachable |
| Secret key (admin API) | ✅ accepted |
| HOMIES migrations on SUPPER-APP | ❌ **not applied**: `public` schema empty, no buckets, 0 users |
| Other applications/tables in exposed schemas | none found; nothing touched |
| Blocker | applying migrations needs DB access (CLI login + DB password, or SQL Editor). Not available to the agent. Steps: docs/SUPABASE_DEPLOYMENT.md |

Phase 01 functionality itself (auth, RLS, private storage, uploads, evaluations, golden references, rules,
settings) re-verified on the local stack: all Phase 01 tests pass unchanged.

### Delivered
- Additive migration `20261201090000_phase02_creative_director.sql` (+ idempotent seed `20261201090100`):
  10 new tables, all with RLS (members only, no DELETE, anon nothing), immutability triggers, budget and
  workflow SQL functions. Existing tables only gained 4 nullable `ProductLine` profile columns.
- Five-step UI in **Phát triển ý tưởng**; rule extraction under Bộ nhớ HOMIES; provider, budget, retrieval
  limits and product-line profiles in Cài đặt. Still exactly six navigation items.
- Retrieval (explainable, no vectors), knowledge preview with founder curation, immutable context snapshots.
- Providers: Mock, Manual (export/import), OpenAI and Gemini (official SDKs, configurable models, server-side keys).
- 3-concept competition, comparison, selection with reason, founder edits as new concepts, reject all.
- Versioned Master Design Brief with approval; combo/collection plans, one artwork plan per required design.
- Deterministic Prompt Factory: 4 targets × each artwork; copy; Markdown/JSON export.
- AI rule extraction → PROPOSED only, with guards against overgeneralisation and fabricated quotes.
- Budget control: estimate + explicit confirmation, server-side reservation, duplicate-request and budget
  blocking, actual cost from token usage, failed/blocked tracking.

### Verification (local Supabase stack, 2026-12-01)
| Check | Result |
|---|---|
| `pnpm lint` | ✅ 0 problems |
| `pnpm typecheck` | ✅ |
| `pnpm test` | ✅ 12 files, 165 tests (Phase 01: 97 + Phase 02: 68) |
| RLS mutation check (RLS off on `DesignProject`) | ✅ 2 security tests failed as expected, passed after restore |
| `pnpm build` | ✅ |
| `pnpm test:e2e` | ✅ 16 tests (incl. full combo-3 workflow and AI rule proposal → approval) |
| `pnpm supabase:check` (local) | ✅ all PASS incl. "Phase 02 migrations applied" |

### Real vs Mock vs Manual
- **Verified:** Mock provider (labelled), Manual import path, all storage/DB/RLS/budget logic.
- **Not verified (pending):** any real OpenAI or Gemini call. No API key or model is configured, and tests use
  simulated SDK clients only. Live AI integration is **pending**.
- Paid-provider behaviour (estimate, confirmation, budget block, timeout, invalid output) was verified with a
  fake paid provider (no network).

### Known limitations
1. SUPPER-APP has no HOMIES schema yet (see blocker). The app cannot be used against it until migrations run.
2. Token estimates before a call are approximations (chars/3 + image allowance); actual cost uses reported tokens × configured price.
3. Concept "distinctness" is a word-overlap heuristic that warns; it does not block.
4. Brief editing covers the main fields and per-artwork layout/message; other fields change via a new AI/manual brief.
5. The estimate shown for brief generation reuses the concept-step estimate (the server re-estimates and confirms before charging).
6. Product-line profiles are empty until the founder fills them in (the AI is told they are missing).
7. Earlier limitations remain (UI prototype not provided; HM-EXP-0001 image awaiting upload; upload size on serverless hosts).

### Phase 03 readiness
Ready to start on explicit approval once: SUPPER-APP migrations are applied and `pnpm supabase:check` passes,
and (for real generation) at least one provider is configured. `AiUsageLog` and the monthly budget are already
shared with image generation.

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
