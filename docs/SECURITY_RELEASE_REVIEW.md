# Security Release Review — V1.0.0-rc.1 (2026-12-01)

| Area | Finding | Status |
|---|---|---|
| Secrets in Git | `git grep` / `git log -p --all` for OpenAI, Gemini, Supabase secret and JWT patterns: none. `.env*` and `backups/` ignored (only `.env.example` / `.env.production.example` tracked, empty values) | ✅ |
| Server-side keys | `src/` reads only `NEXT_PUBLIC_SUPABASE_URL/PUBLISHABLE_KEY`; `OPENAI_API_KEY` / `GEMINI_API_KEY` only in server modules; `SUPABASE_SECRET_KEY` only in `scripts/`; Settings shows booleans, never values | ✅ |
| Logging | no `console.*` in `src/`; provider errors stored truncated (≤ 1,000 chars) without keys; prompts are stored by design in history tables (members only) | ✅ |
| Authentication | Supabase Auth email/password; public sign-up OFF on SUPPER-APP (verified); `requireMember()` on every page/action; proxy validates the JWT (`getClaims`) | ✅ |
| Authorization | Roles FOUNDER / EDITOR (staff) / VIEWER. RLS: reads = member; all writes = FOUNDER or EDITOR (VIEWER read-only incl. storage and AI budget); settings, product-line profiles, founder evaluations, rule confirmation, approvals, library edits, exports = FOUNDER. Server routes check the role too | ✅ (tested) |
| RLS coverage | every public table has RLS (`app_health.rlsEnabled` over all tables); no DELETE grants on history tables; policies verified by tests | ✅ |
| Storage | 3 private buckets; signed URLs 5–30 min; anonymous / non-member access refused (tested); objects referenced by a version cannot be deleted; no public URLs | ✅ |
| Uploads | magic-byte + full decode validation, pixel limits (decompression bombs), size limits, write-once keys | ✅ (Phase 01/03) |
| Input validation | Zod on every action; SQL functions re-validate; parameterised queries | ✅ |
| Duplicate requests | request keys unique for AI usage, jobs, approvals, collection approvals, loops | ✅ |
| Protected transitions | approval gate trigger, revoke-only updates, immutable versions/evaluations/events, founder-only promotion | ✅ |
| Budget | atomic reservation under one advisory lock; project ceiling; ambiguous outcomes counted, never retried | ✅ |
| Audit | approvals, revocations, master events, export events, selection events, usage log | ✅ |
| Error responses | production 404 / redirects do not include stack traces (checked on Vercel); route errors return Vietnamese messages only | ✅ |
| HTTP headers | HSTS (Vercel); added X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy; `poweredByHeader: false` | ✅ (deployed after push) |
| Rate limiting | no application-level rate limiter; Supabase Auth rate-limits sign-in; paid calls are bounded by budget, concurrency and request keys | ⚠ accepted for an internal tool (documented) |
| CSP | not configured (Next inline scripts + signed Supabase image URLs need a tested policy) | ⚠ open, low (internal app, no user-generated HTML) |
| QC report forgery | a member could insert a fabricated QC report via the API; the gate still re-checks every other condition | ⚠ accepted (trusted members) |
| Recovery disk | ephemeral on serverless hosts | ⚠ documented (PRODUCTION_DEPLOYMENT.md) |

No critical finding is open. Open items are low/accepted risks listed above.
