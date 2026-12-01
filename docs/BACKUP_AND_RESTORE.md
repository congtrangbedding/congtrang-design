# Backup and Restore (Phase 05)

Supabase Free includes **no automatic backups** (supabase.com/pricing, read 2026-12-01). Backups are made by the owner
to storage **outside** the Supabase project. No scheduled backup is active: everything below is manual until the
founder sets up a schedule.

## Backup — `pnpm backup:cloud [--out backups/<name>] [--skip-storage]`

Read-only against SUPPER-APP (checks that the CLI is linked to the project in `.env.local`):
- `schema.sql`, `data.sql` (all HOMIES data incl. founder evaluations, rules, references, approvals, settings, auth
  users), `migration_history.sql` via `supabase db dump --remote`;
- `storage/<bucket>/…`: every object of `homies-references`, `homies-previews`, `homies-candidates` (Golden References,
  approved originals, previews);
- `backup-manifest.json`: SHA-256 and size of every file + exact row count of every public table at backup time.

No API keys are written. `backups/` is git-ignored and contains founder data: copy it to an encrypted disk or a private
drive (not the same Supabase project).

Proposed operational defaults (not automated): database backup daily (`--skip-storage`), full backup weekly, and an
extra backup before every migration (done: `backups/20261201-pre-phase05/`).

## Restore drill — `pnpm restore:verify-local --from backups/<name> --confirm-wipe-local`

Runs only against the LOCAL Docker stack (refuses other hosts): verifies backup checksums, resets the local database
(all migrations), loads `data.sql` in one transaction (triggers disabled for the session), compares every table's row
count with the backup manifest, and checks backed-up original images against the SHA-256 stored in the database.
Afterwards run `pnpm supabase:reset` and re-create local accounts.

Verified 2026-12-01 with `backups/20261201-pre-phase05` (cloud before Phase 05): backup integrity 3/3 files, row counts
35/35 tables. Image checksum verification ran with 0 images (the cloud has no uploaded images yet): **not yet exercised
with real image files.**

## Restoring production (only if needed)

1. Never restore over live data you have not backed up; prefer a **new, empty** Supabase project.
2. In the new project: `supabase link`, `supabase db push` (schema, RLS, buckets), load `data.sql` with `psql
   --single-transaction` (session_replication_role = replica, owner only), upload the `storage/` folders to the same
   bucket paths.
3. `pnpm supabase:check` + `pnpm supabase:smoke-cloud --confirm-cloud`; compare row counts with `backup-manifest.json`.
4. Point `.env.local` / the hosting environment at the restored project only after both pass; redeploy.

Limitations: auth users are restored with their password hashes; storage objects must be re-uploaded with the same keys
(versions reference them); a pause of a Free project (after 7 days of inactivity) is not data loss — resume it in the
Dashboard.
