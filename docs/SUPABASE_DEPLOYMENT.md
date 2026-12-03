# Supabase Deployment: SUPPER-APP

The founder's existing Supabase project (display name **SUPPER-APP**) hosts HOMIES. Do not create another
project. The display name is not the database name or project ref; the app only uses the URL and keys in `.env.local`.

## 1. Verified project (Phase 02.1, 2026-12-01)

| Item | Verified value |
|---|---|
| Project ref (from `NEXT_PUBLIC_SUPABASE_URL`) | `pxgtkyzdrmbgqwpcxhox` |
| CLI-linked project (`supabase/.temp`, git-ignored) | same ref, name **SUPPER-APP**, the only project in the account |
| Region / Postgres | ap-northeast-1 / 17.12 · status ACTIVE_HEALTHY |
| Supabase CLI | 3.4.0 (logged in; access token kept by the CLI, never in the repo) |

## 2. Migration history

| Version | Name | Before Phase 02.1 | After |
|---|---|---|---|
| 20261130120000 | phase01_schema | applied | applied |
| 20261130120100 | phase01_supabase_security | applied | applied |
| 20261130120200 | phase01_storage | applied | applied |
| 20261130120300 | phase01_seed | applied | applied |
| 20261201090000 | phase02_creative_director | applied | applied |
| 20261201090100 | phase02_seed | applied | applied |
| 20261202090000 | phase03_artwork_engine | — | applied 2026-12-01 (see §2a) |
| 20261202090100 | phase03_seed | — | applied 2026-12-01 |
| 20261203090000 | phase04_quality_control | — | applied 2026-12-01 (see §2b) |
| 20261203090100 | phase04_seed | — | applied 2026-12-01 |
| 20261204090000 | phase05_library_release | — | applied 2026-12-01 (see §2c) |
| 20261205090000 | v101_artwork_dna | — | applied 2026-12-01 (see §2d) |
| 20261206090000 | phase051_reference_normalization | — | applied 2026-12-03 (see §2e) |
| 20261207090000 | v110_lean_smart_score | — | applied 2026-12-03 (see §2f) |
| 20261208090000 | v120_smart_design | — | applied 2026-12-03 (see §2g) |
| 20261209090000 | v130_core_rules | — | applied 2026-12-03 (see §2g) |
| 20261210090000 | v121_brief_catalog | — | **not applied** (awaiting founder approval) |

All six were already applied by the founder before Phase 02.1 started (the report from Phase 02 said "not applied";
that was true at the time). `supabase db push --dry-run` reported **"Remote database is up to date"**, so nothing was
pushed and no migration was replayed or repaired.

Additional checks:
- **Schema drift:** a `pg_dump` of the cloud schema and of a local stack built from the same files are line-for-line
  identical (1,392/1,392 significant lines).
- **Preflight of the files:** no `DROP TABLE`, `DROP SCHEMA`, `TRUNCATE` or `DELETE FROM`; one `DROP CONSTRAINT`
  (replaced by a stricter constraint in the same file); no credentials; no test accounts or mock data in seeds.
- **Cloud contents:** `public` holds only the 18 HOMIES tables, all with RLS and policies. No other application's
  tables, schemas or buckets exist.
- **Security advisors:** no errors. Three intentional warnings: `app_health()` callable by anon/authenticated (public
  health check, booleans and counts only) and `is_app_member()` callable by authenticated (used by every RLS policy).

### 2a. Phase 03 status on the cloud

**Applied 2026-12-01** with the founder's approval, after public sign-up was switched OFF (verified:
`/auth/v1/settings` → `disable_signup: true`). Steps run: backup to `backups/20261201-pre-phase03/` (schema, data,
migration history; both buckets were empty) → dry run listed exactly the two Phase 03 files → `db push --remote` →
`pnpm supabase:check` all PASS (Phase 03 applied, `homies-candidates` private) → `pnpm build && pnpm supabase:smoke-cloud
--confirm-cloud` 39/39 PASS, cloud data identical to before. Phase 03 features themselves (generation, candidates) have
not been exercised on the cloud; the golden image is still not uploaded and live image APIs are unverified.

History of the earlier check (read-only, before the push):


- All 6 Phase 01/02 migrations are applied. A FOUNDER member exists (`pnpm supabase:check` passes).
- **Outstanding before cloud activation is complete:** public sign-up is still **ON** (Auth settings), and the
  HM-GOLDEN-SEASONAL-001 image has not been uploaded. Following the Phase 03 instruction to block remote production
  writes until activation is verified, the Phase 03 migrations were **not** pushed to SUPPER-APP.
- To activate Phase 03 on the cloud, once sign-up is OFF and you approve the push:
  1. Back up (§7), including `homies-candidates` once it exists.
  2. `pnpm exec supabase db push --remote --dry-run`. The output must list exactly `20261202090000_phase03_artwork_engine.sql` and
     `20261202090100_phase03_seed.sql`.
  3. `pnpm exec supabase db push --remote`.
  4. `pnpm supabase:check`: "Phase 03 … applied" and "Bucket homies-candidates … private" must PASS.
  5. `pnpm build && pnpm supabase:smoke-cloud --confirm-cloud` (it now also counts the Phase 03 tables and the candidates
     bucket, and leaves no trace).
- The migration is additive. It adds 8 tables, one `AiUsageLog` column (`chargeAssumed`, default false), a private bucket, and
  functions. It also replaces `reserve_ai_usage`/`ai_usage_month`/`app_health` with compatible versions (the shared spend now
  counts possibly-charged failures). Existing rows are untouched.

### 2b. Phase 04 status on the cloud

**Applied 2026-12-01** with the founder's approval: sign-up OFF verified → backup `backups/20261201-pre-phase04/`
(schema, data, migration history; buckets empty) → dry run listed exactly the two Phase 04 files → `db push --remote` →
`pnpm supabase:check` all PASS (incl. Phase 04) → `pnpm build && pnpm supabase:smoke-cloud --confirm-cloud` 39/39,
cloud data identical to before. Phase 04 features have not been exercised with real cloud data; live AI APIs unverified.
The Vercel deployment shows Phase 04 only after the new code is pushed and deployed.

History of the earlier read-only check:


- Cloud: Phase 01–03 applied, public sign-up OFF, 1 FOUNDER member, HM-GOLDEN-SEASONAL-001 still AWAITING_UPLOAD.
  `pnpm supabase:check` reports "Phase 04 … applied: FAIL" (expected). The Vercel deployment's `/api/health` is `ok`
  for Phases 02–03; the app shows an explanatory message in Bước 6 and hides dashboard quality metrics until Phase 04
  is applied.
- Phase 04 was developed and verified on the local stack only; nothing was written to SUPPER-APP.
- To apply (after the founder approves): back up (§7) → `pnpm exec supabase db push --remote --dry-run` must list
  exactly `20261203090000_phase04_quality_control.sql` and `20261203090100_phase04_seed.sql` → push → `pnpm supabase:check`
  (Phase 04 PASS) → `pnpm build && pnpm supabase:smoke-cloud --confirm-cloud` (counts the Phase 04 tables) → redeploy
  Vercel if needed.
- The migration is additive: 9 tables, 1 enum, columns `ReferenceArtwork.sourceArtworkVersionId`,
  `RuleProposal.sourceArtworkEvaluationIds` / `details`, a column-level `UPDATE (status)` grant on `EvaluationRubric`
  for founders (trigger-guarded), functions and triggers; `app_health` gains `phase04`. Existing rows are untouched;
  no bucket is added (approved originals stay in `homies-candidates`).

### 2c. Phase 05 status on the cloud (2026-12-01)

- **Applied 2026-12-01** with the founder's approval: sign-up OFF verified → fresh backup
  `backups/20261201-pre-phase05-push/` → dry run listed only the Phase 05 file → push → `pnpm supabase:check` all PASS
  (incl. Phase 05) → cloud smoke 39/39, data identical to before. The existing member is still FOUNDER; library empty.
- Earlier preparation: backup `backups/20261201-pre-phase05/` (`pnpm backup:cloud`, with row counts and checksums;
  restore drill passed locally 35/35 tables). Cloud contents at that time: 1 project, 1 reference, 1 member, no artwork
  versions, no approvals, no storage objects.
- To apply after approval: `pnpm exec supabase db push --remote --dry-run` (must list only
  `20261204090000_phase05_library_release.sql`) → push → `pnpm supabase:check` (Phase 05 PASS) → `pnpm build &&
  pnpm supabase:smoke-cloud --confirm-cloud` → deploy the code (push to GitHub → Vercel).
- Effect on existing data: the single FOUNDER member keeps full rights; existing write policies switch from "member" to
  "writer" (FOUNDER/EDITOR), so behaviour is unchanged for current accounts. No approval exists yet, so the library
  backfill creates nothing.

### 2d. V1.0.1 (Artwork DNA Analyzer) status on the cloud (2026-12-01)

- **Applied 2026-12-01** with the founder's approval: sign-up OFF verified → backup
  `backups/cloud-2026-12-01T11-15-17/` (39 tables, 6 storage files) → dry run listed only the V1.0.1 file → push →
  `pnpm supabase:check` all PASS (incl. V1.0.1) → cloud smoke 39/39, data identical to before. The smoke script now
  checks invariants instead of the initial seed state, because the founder has since uploaded the Golden original, added
  founder evaluations and rubric versions (all preserved).
- Earlier preparation: Additive only: one new table `ReferenceArtworkAnalysis` (RLS, immutable), six new nullable / empty-default
  columns on `ReferenceArtwork`, two functions, `app_health` gains `dnaAnalyzer`. Existing rows, founder evaluations,
  Golden References and approvals are untouched.
- To apply after approval: sign-up OFF check → `pnpm backup:cloud` → `pnpm exec supabase db push --remote --dry-run`
  (must list only `20261205090000_v101_artwork_dna.sql`) → push → `pnpm supabase:check` (DNA analyzer PASS) →
  `pnpm build && pnpm supabase:smoke-cloud --confirm-cloud` → push the code (Vercel). Apply the migration **before**
  deploying the code.

### 2e. Phase 05.1 (reference normalization) status on the cloud (2026-12-03)

- **Applied 2026-12-03** with the founder's approval: sign-up OFF verified (`disable_signup: true`) → backup
  `backups/cloud-2026-12-03T04-13-55/` (40 tables, 12 storage files) → dry run listed only the Phase 05.1 file → push →
  `pnpm supabase:check` all PASS (incl. Phase 05.1) → cloud smoke 39/39, cloud data identical to before.
- Smoke script adjusted: the founder reclassified HM-GOLDEN-SEASONAL-001 as `POSITIVE_REFERENCE` (2026-12-03 03:23 UTC),
  so the retrieval check now follows the reference's current classification instead of assuming it is still Golden.
- Additive only: two new tables (`ReferenceRegionDetection`, `ReferenceNormalization`, RLS, immutable), one nullable
  column `ReferenceArtwork.normalizationId`, two functions, storage delete policy recreated (also protects normalized
  outputs), `app_health` gains `phase051`. No existing row was changed.

### 2f. V1.1 Lean Premium status on the cloud (2026-12-03)

- **Applied 2026-12-03** with the founder's approval: sign-up OFF verified → backup `backups/cloud-2026-12-03T05-07-20/`
  (42 tables, 18 storage files) → dry run listed only the V1.1 file → push → `pnpm supabase:check` all PASS (incl.
  V1.1) → cloud smoke 39/39, cloud data identical to before.
- Additive only: new nullable / defaulted columns and consistency constraints on `ReferenceArtworkAnalysis`, one index,
  `app_health` gains `v110`. Existing analyses read as `analysisMode = 'DEEP'`; no row was rewritten.

### 2g. V1.2 Smart Design + V1.3 Core Rules V3.0 on the cloud (2026-12-03)

- **Applied 2026-12-03** with the founder's approval: sign-up OFF verified → backup `backups/cloud-2026-12-03T07-40-52/`
  (42 tables, 18 storage files) → dry run listed exactly the two files → push → `pnpm supabase:check` all PASS (incl.
  V1.2, V1.3) → cloud smoke 39/39, cloud data identical to before.
- Additive only: CreativeOption (164 initial options), CreativeAutoBrief, CoreRuleVersion (V1.0 history, V3.0 active),
  new nullable columns / constraints. No existing row rewritten; existing Smart Scores stay smart-1.0.

### Applying future migrations (official workflow)

```bash
pnpm exec supabase migration list --remote     # compare local and remote history
pnpm exec supabase db push --remote --dry-run  # must list only the new HOMIES files
pnpm exec supabase db push --remote           # apply (without --remote, CLI 3.x targets the LOCAL stack)
pnpm supabase:check
```

Never use `supabase db reset --remote`, `migration repair` without understanding the history, `DROP SCHEMA ... CASCADE`,
or `supabase config push` (it would push the whole local config: localhost Site URL, disabled email confirmations, etc.).

## 3. Initial data on the cloud (verified, not re-seeded)

- Six product lines: FAMILY, GIFT, KIDS, LIVING_SET, SEASONAL, SIGNATURE.
- HM-EXP-0001 "Dê mang lộc về" (SEASONAL): founder 100/100, VERY_HIGH, verbatim comment; historical AI 94/90 stored as a
  separate `AI_HISTORICAL` row.
- HM-GOLDEN-SEASONAL-001: `AWAITING_UPLOAD` (no substitute image).
- Seasonal Commercial Rubric v0.1: PROPOSED, SEASONAL only. Expert rules: none (nothing auto-confirmed).
- Settings: `monthlyAiBudgetVnd` 2,000,000 · `qualityTargetScore` 95 · `maxImageOperationsPerProject` 12 ·
  `retrievalLimits`. The seeds use `ON CONFLICT DO NOTHING`, so founder changes are never overwritten.
- No AI provider configured (no paid calls possible).

## 4. Storage

| Bucket | Public | Max size | Types |
|---|---|---|---|
| `homies-references` | no | 30 MB | PNG, JPEG, WebP |
| `homies-previews` | no | 5 MB | WebP |

Policies: members read and upload; members may delete only objects no `ReferenceArtwork` row references; no update
policy (objects can never be overwritten). Verified on the cloud: upload, overwrite refused, non-image refused, signed
URL returns the original byte-for-byte, public URL / anonymous / non-member access refused. Supabase Free: 1 GB total.

## 5. Authentication

Current cloud settings (read via the Auth API and `supabase config diff`):

| Setting | Cloud value | Required |
|---|---|---|
| Email + password provider | on | on |
| **Allow new users to sign up** | OFF (verified 2026-12-01) | OFF |
| Email confirmations | on | on (accounts are created confirmed by an admin) |
| Minimum password length | 6 | 10 recommended |
| Site URL | `http://localhost:3000` | deployed domain later (Phase 05) |
| Auth users / HOMIES members | 1 / 1 (FOUNDER `congtrangbedding@…`) | founder account |

While sign-up is on, anyone could create an Auth account, but **cannot read or write any HOMIES data or file**: every
table and both buckets require an `AppMember` row, which only an admin can add. This was verified on the cloud with a
signed-in non-member. Sign-up is now OFF.

### Changing a password

The app has no password-reset page yet (a recovery email would land on the Site URL with nowhere to type a new
password). The owner sets one from their own terminal instead:

```bash
pnpm supabase:set-password <email>            # cloud (.env.local); add --env .env.supabase-local for the local stack
```

The password is typed twice in a hidden prompt (min 12 characters), never accepted as an argument, never printed. The
script then signs in once with the publishable key to confirm it works and reports the HOMIES role.

### Roles

`AppMember.role` is `FOUNDER` (Founder/Admin) or `EDITOR` (Designer/Staff). Both currently have the same data access;
membership itself is the security boundary. A read-only **Viewer** role does not exist yet. Adding it needs a new
migration and RLS write checks, and is deferred until the founder approves it.

### Founder account (the founder controls email and password)

1. Dashboard → **Authentication → Sign In / Providers → Email**: switch **Allow new users to sign up** OFF; set
   **Minimum password length** to 10 or more. Save.
2. **Authentication → Users → Add user → Create new user**: founder email, a strong password chosen by the founder,
   tick **Auto Confirm User**.
3. On the founder's computer: `pnpm supabase:add-member <founder-email>` (role FOUNDER). Staff:
   `pnpm supabase:add-member <email> --role EDITOR` after step 2 for their address.
4. `pnpm supabase:check`: every line PASS, including "At least one HOMIES member exists".
5. `pnpm dev` → http://127.0.0.1:3000 → sign in. The sidebar must show **SUPABASE CLOUD**.

No passwords are stored in the repository or created by scripts. (Invitation emails are not used: the app has no
set-password page in V1.0.)

## 6. Cloud smoke test (non-destructive)

```bash
pnpm build                                     # production build with .env.local (cloud)
pnpm supabase:smoke-cloud --confirm-cloud      # or add --skip-app to skip the browser part
```

What it touches and how it cleans up:
- Two temporary Auth users `homies-smoke-*-<run>@example.com` with random passwords that are never printed; one gets
  a temporary `EDITOR` membership. Both are deleted at the end (membership cascades).
- One 16×16 probe PNG at `homies-references/smoke-test/<run>.png`, deleted at the end; never registered as a reference.
- The Phase 02 workflow runs through the real SQL functions as the member, **inside one transaction that ends with
  ROLLBACK** and also contains a commit guard (a deferred foreign key that can never be satisfied), so it cannot be
  committed. Phase 02 history rows are immutable by design, so committed smoke rows could never be removed.
- It snapshots the cloud before and after (row counts of all 18 tables, checksums of product lines, references,
  evaluations, rules, rubrics and settings, user count, storage listing) and fails unless they are identical.

Result on 2026-12-01: **39 passed, 0 failed**. See docs/PHASE_STATUS.md.

## 7. Backup and recovery

Supabase Free has **no automatic backups**. Back up before every migration and regularly (e.g. weekly).

### Database

```bash
D=backups/$(date +%Y%m%d)
mkdir -p $D
pnpm exec supabase db dump --remote -f $D/schema.sql                       # schema, policies, functions
pnpm exec supabase db dump --remote --data-only -f $D/data.sql             # data of the HOMIES tables
pnpm exec supabase db dump --remote --data-only --schema supabase_migrations -f $D/migration_history.sql
```

`backups/` is git-ignored. The dumps contain founder data: keep them private (encrypted disk or a private drive).
A backup was taken before Phase 02.1: `backups/20261201-pre-phase02.1/`.

### Storage (original images)

The originals are the most valuable data. Copy both buckets:

```bash
pnpm exec supabase storage cp -r ss:///homies-references $D/storage/homies-references --remote
pnpm exec supabase storage cp -r ss:///homies-previews   $D/storage/homies-previews   --remote
```

Each `ReferenceArtwork` row stores the SHA-256 checksum of its original, so a restored file can be verified.

### Safe recovery

1. Never restore over a live project with data you have not backed up first (take a fresh dump).
2. Prefer restoring into a **new, empty** Supabase project: link it, `supabase db push` (recreates schema, RLS, buckets),
   then load `data.sql` with `psql` (`--single-transaction`; history triggers may need `SET session_replication_role = replica`
   during the import, done only by the owner), then upload the storage folders to the same paths.
3. Run `pnpm supabase:check` and `pnpm supabase:smoke-cloud --confirm-cloud` against the restored project.
4. Point `.env.local` at it only after both pass.

## 8. Local vs cloud separation

| | Cloud (SUPPER-APP) | Local stack |
|---|---|---|
| Env file | `.env.local` | `.env.supabase-local` (written by `pnpm supabase:start`) |
| Commands | `pnpm dev`, `pnpm build`, `pnpm start`, `supabase:check`, `supabase:add-member`, `supabase:smoke-cloud` | `pnpm dev:local`, `pnpm test`, `pnpm test:e2e`, `supabase:reset` |
| UI indicator | **SUPABASE CLOUD** (green) | **LOCAL DEVELOPMENT** (amber) |
| `/api/health` | `"environment": "CLOUD"` | `"environment": "LOCAL"` |
| Destructive setup | never | tests wipe and re-seed (local only) |

Test helpers refuse any non-localhost Supabase URL. `pnpm supabase:reset` only targets the local stack.

## 9. Hosting the web app (not part of Phase 02/02.1)

Any Node.js host works (env: the two `NEXT_PUBLIC_SUPABASE_*` values, optional AI keys; never `SUPABASE_SECRET_KEY`).
Set Auth → URL Configuration → Site URL to the deployed domain. Hosts with small request-body limits (e.g. Vercel
≈ 4.5 MB) need direct-to-storage uploads for large originals: to be decided with the hosting choice (Phase 05).

## Supabase Free limits

1 GB storage, 500 MB database, 50 MB per file, project pauses after 7 days without activity, no automatic backups.
