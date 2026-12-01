# Supabase Setup: HOMIES AI Design Studio

This guide connects the app to the founder's **Supabase Free** project.
It takes about 20 minutes and needs no programming beyond copying values.

> **Status:** the code, migrations and checks are ready and were verified against a
> *local* Supabase stack. A live hosted Supabase connection has **not** been verified yet,
> because it needs the credentials from the steps below.

---

## What you will create

| Item | Where | Notes |
|---|---|---|
| Supabase project (Free) | supabase.com | Region **Southeast Asia (Singapore)** is closest to Vietnam |
| Database tables, security rules, buckets | 4 SQL migrations in `supabase/migrations/` | applied once |
| Founder login | Supabase → Authentication → Users | created by you; public sign-up stays **off** |
| `.env.local` | project folder on your computer | holds the URL + keys; never committed to Git |

---

## Step 1: Create the project

1. Sign in at https://supabase.com → **New project**.
2. Name: `homies-design-studio`. Region: **Southeast Asia (Singapore)**. Plan: **Free**.
3. Set a strong **database password** and store it in your password manager.
   (The app itself does not need it. Only the CLI `link` step in Step 3 asks for it.)

## Step 2: Turn OFF public registration

Supabase Dashboard → **Authentication → Sign In / Providers**:

- **Allow new users to sign up** → **OFF**  ← required
- Email provider → enabled (used for password login)
- Anonymous sign-ins → OFF

Supabase Dashboard → **Authentication → URL Configuration**:

- Site URL: `http://127.0.0.1:3000` for now (change it to the real domain when the app is deployed).

Even if sign-up were accidentally enabled, a new account would see **nothing**: the database
only gives data to accounts listed in the `AppMember` table.

## Step 3: Apply the database migrations

Pick **one** option.

**Option A: Supabase CLI (recommended; repeatable)**

```bash
pnpm exec supabase login                         # opens the browser once
pnpm exec supabase link --project-ref <PROJECT_REF>   # Project Settings → General → Reference ID; asks for the DB password
pnpm exec supabase db push --remote --dry-run    # shows the HOMIES migrations it will apply
pnpm exec supabase db push --remote              # applies them (CLI 3.x: without --remote it targets the local stack)
```

**Option B: SQL Editor (no CLI)**

Supabase Dashboard → **SQL Editor** → New query. Paste and **Run** each file, **in this order**:

1. `supabase/migrations/20261130120000_phase01_schema.sql`
2. `supabase/migrations/20261130120100_phase01_supabase_security.sql`
3. `supabase/migrations/20261130120200_phase01_storage.sql`
4. `supabase/migrations/20261130120300_phase01_seed.sql`

The result: 6 product lines, the founder evaluation **HM-EXP-0001**, the Golden Reference
**HM-GOLDEN-SEASONAL-001** (awaiting the real image), default settings, two **private**
buckets (`homies-references`, `homies-previews`), and RLS on every table.

> Do not run the files twice with Option B. The seed file is safe to repeat, but the others are not.
> The CLI keeps track of what has been applied automatically.

## Step 4: Create the founder account

Supabase Dashboard → **Authentication → Users → Add user → Create new user**:

- Email: the founder's email
- Password: a strong password (minimum 10 characters)
- ✅ **Auto Confirm User**

## Step 5: Give that account access to HOMIES

Supabase Dashboard → **SQL Editor** → run (replace the email):

```sql
INSERT INTO "AppMember" ("userId", "role")
SELECT id, 'FOUNDER' FROM auth.users WHERE email = 'founder@example.com'
ON CONFLICT ("userId") DO NOTHING;
```

(Alternative after Step 6, if the secret key is set: `pnpm supabase:add-member founder@example.com`.)

## Step 6: Fill in `.env.local`

Copy `.env.example` to `.env.local` in the project folder and fill in:

| Variable | Where to find it | Required |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → Data API → Project URL | yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project Settings → API Keys → **Publishable key** (`sb_publishable_…`) | yes |
| `SUPABASE_SECRET_KEY` | Project Settings → API Keys → **Secret key** (`sb_secret_…`) | only for admin scripts |

Rules:
- The **publishable** key is designed to be public; RLS protects the data.
- The **secret** key bypasses all security. Keep it only in `.env.local` on your own computer.
  Never paste it into chat, email, a `NEXT_PUBLIC_` variable, or a hosting dashboard for the web app.
  If it ever leaks: Project Settings → API Keys → roll (rotate) it.

## Step 7: Verify

```bash
pnpm supabase:check
```

Every line should say `PASS`. It checks: database reachable, migrations applied, 6 product lines,
RLS on, both buckets private, signed-out visitors blocked, and (with the secret key) that a member
exists and HM-EXP-0001 / HM-GOLDEN-SEASONAL-001 are present. It never prints keys.

## Step 8: Use the app

```bash
pnpm dev          # http://127.0.0.1:3000
```

Sign in → **Bộ nhớ HOMIES** → "Dê mang lộc về" → **Tải lên ảnh gốc** with the genuine file.
The original is stored byte-for-byte; WebP previews are generated automatically.

---

## Migrating existing local data (optional)

Before Supabase, Phase 01 stored data in a local Docker database (`homies-db`) and a `./storage`
folder. Nothing there was deleted. At the time of the switch it contained **only the seed data**
(6 product lines, HM-EXP-0001, HM-GOLDEN-SEASONAL-001, default settings, no images), which the
Supabase seed migration already recreates. So there is normally nothing to migrate.

If you added data locally, copy it like this (needs `SUPABASE_SECRET_KEY`):

```bash
pnpm legacy:db:up                 # start the old local database
pnpm legacy:migrate               # DRY RUN: shows exactly what would be copied; changes nothing
pnpm legacy:migrate --apply       # copy it
pnpm legacy:migrate               # should now say "Nothing to migrate"
```

Safety properties: the dry run is the default, nothing is ever deleted or overwritten, records are
matched by their codes so the seeded HM-EXP-0001 is not duplicated, every image's SHA-256 is
verified before upload, and re-running is harmless.

---

## Supabase Free plan limits that matter

| Limit | Value | How the app copes |
|---|---|---|
| Storage | 1 GB | originals ≤ 30 MB; compressed WebP previews (~50–350 KB); usage shown on Tổng quan |
| Max file size | 50 MB (bucket capped at 30 MB) | validated before upload |
| Database | 500 MB | text data only; ample for years of evaluations |
| Inactivity | project **pauses after 7 days** without requests | open the app weekly, or restore from the dashboard |
| Backups | **not included** on Free | see below |

### Backups (manual on Free)

```bash
pnpm exec supabase db dump --remote -f backups/homies-schema.sql
pnpm exec supabase db dump --remote --data-only -f backups/homies-data.sql
```

Images: download the `homies-references` bucket from the Dashboard (Storage) periodically.
`backups/` is git-ignored. Store copies somewhere safe (not only on this computer).

---

## Local development stack (developers only)

A full local Supabase (Docker) is used for automated tests. It never touches the hosted project.

```bash
pnpm supabase:start     # starts it and writes .env.supabase-local (git-ignored)
pnpm test               # unit + integration tests against the local stack
pnpm test:e2e           # browser tests (builds the app against the local stack)
pnpm dev:local          # run the app against the local stack
pnpm supabase:stop
```
