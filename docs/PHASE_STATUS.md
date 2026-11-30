# Phase Status

| Phase | Name | Status | Checkpoint |
|---|---|---|---|
| 00 | Documentation & architecture | ✅ Complete (2026-11-30) | `1cbfba8` |
| 01 | Foundation & HOMIES Knowledge | ✅ Complete (2026-11-30) | see `git log` ("feat: phase 01 …") |
| 02 | AI Creative Director | ⏳ Not started. Awaiting explicit go-ahead. | — |
| 03 | Premium Artwork Engine | Not started | — |
| 04 | Quality Control & Approval | Not started | — |
| 05 | Master Artwork Library & Release | Not started | — |

## Phase 01: Foundation & HOMIES Knowledge

### Delivered
- **Foundation:** Next.js 16 App Router, TypeScript strict, Tailwind 4, Prisma 7 + PostgreSQL 16
  (Docker, port 5433), Zod 4, Sharp, Vitest, Playwright. `.env.example`, dev scripts, one
  migration (`init`) with DB-level CHECK constraints, idempotent seed, `/api/health`.
- **Storage:** `StorageAdapter` interface + `LocalPrivateStorage` (server-generated keys,
  path-traversal guard, write-once, outside `public/`). Images are served only via `/api/images/<id>`.
- **Upload validation:** real content decode (PNG/JPEG/WebP only), size ≤ 30 MB, short side
  ≥ 300 px, long side ≤ 16,000 px, full decode to reject corrupt files, duplicate check by SHA-256.
- **UI:** Lean Premium shell (forest-green sidebar, cream background, white cards), Vietnamese,
  exactly six nav items. Phase 02–05 pages are labelled "Chưa triển khai".
- **Tổng quan:** six product lines with reference counts; founder evaluation count; Golden
  Reference count; approved artwork marked "Chưa triển khai"; monthly budget; recorded AI usage (0 ₫, none exists).
- **Bộ nhớ HOMIES:** reference library (upload, preview, title, product line, style, tags,
  collection, four classifications, search, filters, detail page, upload-later for
  AWAITING_UPLOAD, metadata edit); founder evaluations (aesthetic, commercial, confidence,
  positive and negative signals, comment; explicit scores; append-only history); expert rules
  (create, versioned edit, approve, archive, product-line and source-evaluation links).
- **Cài đặt:** monthly AI budget (2,000,000), quality target (95), max image operations (12).
- **Seed:** six product lines; settings defaults; HM-EXP-0001 "Dê mang lộc về" (founder
  100/100, VERY_HIGH, verbatim comment, 10 positive signals); independent AI_HISTORICAL row
  (94/90/92); HM-GOLDEN-SEASONAL-001 as AWAITING_UPLOAD with validations PENDING.

### Verification (2026-11-30)
| Check | Result |
|---|---|
| `pnpm lint` | ✅ 0 errors, 0 warnings |
| `pnpm typecheck` | ✅ pass |
| `pnpm test` (Vitest) | ✅ 8 files, 77 tests passed |
| `pnpm build` | ✅ pass |
| `pnpm test:e2e` (Playwright, production build) | ✅ 9 tests passed |
| Migration `init` on `homies` and `homies_test` | ✅ applied |
| Seed run 3× on `homies` | ✅ idempotent (no duplicates) |
| Visual check (screenshots of dashboard and detail page) | ✅ matches the documented Lean Premium baseline |

### Known limitations
1. **No authentication.** Anyone who can reach the server can read and change data. The app
   binds to 127.0.0.1 only. Basic access control is planned for Phase 05.
2. **Approved UI prototype not provided.** The styling follows `docs/UI_STANDARD.md` baseline
   tokens and needs reconciling once the prototype is shared.
3. **HM-EXP-0001 image is AWAITING_UPLOAD.** The founder must upload the genuine file from its
   detail page. Its `createdAt` is the seed time, not the original evaluation date.
4. Product-line Vietnamese names (e.g. "Bộ Living Set", "Signature") are placeholders for the founder to confirm.
   There is no UI to edit them yet.
5. Positive signals for HM-EXP-0001 are stored in English as supplied in the brief.
6. Rubric versions are deferred to Phase 02 (not among the five Phase 01 models).
7. Previews are resized on every request (no cache). Fine for single-user scale.
8. On Windows, the stored file's read-only attribute is best-effort. Write-once is enforced by
   the `wx` open flag and the DB state machine (upload only from AWAITING_UPLOAD).
9. A reference's metadata (title, tags, classification) is editable and not versioned. Only
   evaluations and rules keep history.
10. A Golden Reference code is kept if the reference is later reclassified or moved to another product line.
11. No backup automation yet (manual `pg_dump` + copy `storage/`, see README).
12. Tests and E2E need Docker Postgres running (`pnpm db:up`).

### Not verified
- Behaviour on mobile and tablet viewports (layout is responsive by design but was only
  screenshot-checked at 1440×900).
- Upload of a real ~30 MB image (limit tested with small fixtures and a reduced cap).
- Accessibility audit (WCAG) not run beyond semantic markup and labelled controls.

## Phase 02 readiness

Ready to start on explicit approval. Inputs that would help:
1. The approved Lean Premium prototype (to reconcile the UI).
2. The genuine "Dê mang lộc về" image, uploaded via the app.
3. Confirmation of the Vietnamese product-line names.
4. The decision on which text provider to wire first (OpenAI or Gemini). Mock providers are used in tests regardless.
