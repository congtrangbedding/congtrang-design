# Legacy: local Prisma + Docker PostgreSQL (Phase 01, before Supabase)

Kept for reference and for migrating any existing local data to Supabase.
Not used by the application, not type-checked, not linted.

- `prisma-local/schema.prisma`, `prisma-local/migrations/`: the original schema. Its SQL is
  reproduced exactly in `supabase/migrations/20261130120000_phase01_schema.sql`.
- `prisma-local/seed.ts`: the original TypeScript seed (replaced by
  `supabase/migrations/20261130120300_phase01_seed.sql`).
- The local database runs from `docker-compose.yml` (container `homies-db`, port 5433).
  It was NOT deleted. To copy its data and images to Supabase, see
  `docs/SUPABASE_SETUP.md` → "Migrating existing local data".
