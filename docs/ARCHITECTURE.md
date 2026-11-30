# Architecture — HOMIES AI Design Studio V1.0 (Lean Premium)

## 1. Shape

A single Next.js App Router application (modular monolith) with one PostgreSQL
database and local private file storage. No queues, no caches, no separate services.
Long-running AI calls are executed in request handlers / server actions with
explicit user triggers, timeouts and server-side limits.

```
Browser (Vietnamese UI, desktop-first)
   │
Next.js App Router
   ├── app/(studio)/…           pages for the six nav items
   ├── server actions / route handlers (Zod-validated)
   │
   ├── src/modules/
   │     knowledge/             Module 01
   │     creative-director/     Module 02
   │     studio/                Module 03 (generation, evaluation, refinement)
   │     quality/               five-layer QC + approval gate
   │     library/               Module 04 (approved, export, manifest)
   │     budget/                estimates, ledger, limits
   │
   ├── src/providers/
   │     image/   ImageProvider: manual | openai | gemini | mock
   │     text/    TextProvider (brief, prompt, AI evaluation): openai | gemini | mock
   │
   ├── src/storage/  StorageAdapter: local-private (V1) → object storage (later)
   └── src/lib/      prisma client, env (Zod), sharp image utils, errors
   │
PostgreSQL (Prisma)          storage/ (git-ignored, private)
```

## 2. Five-phase Lean Premium architecture (confirmed)

| Phase | Name | Delivers | Modules |
|---|---|---|---|
| 01 | Foundation & HOMIES Knowledge | App shell, six-item nav, DB schema core, storage adapter, upload validation, reference library, evaluations, expert rules, Golden References, rubric versions, dashboard (real counts only), seed HM-EXP-0001 | 01, Dashboard, Settings (base) |
| 02 | AI Creative Director | Metadata retrieval, concept development, Master Design Brief, image prompt, TextProvider (mock + real), input control (QC L1) | 02 |
| 03 | Premium Artwork Engine | ImageProvider (manual/openai/gemini/mock), modes MANUAL/SINGLE/PREMIUM, candidates, versions, budget ledger + server limits, generation control (QC L2) | 03 |
| 04 | Quality Control & Approval | AI cross-check (L3), smart refinement loop (L4), final quality gate (L5), founder evaluation on candidates, approval workflow | 03 + quality |
| 05 | Master Artwork Library & Release | Immutable library, filters/search, versions, export, Combo Image Factory manifest, backup docs, basic access control, release checklist | 04 |

Each phase ends with lint, typecheck, tests, build, documented limitations and a
Git checkpoint. Phases never start automatically.

## 3. Key abstractions

### ImageProvider
```ts
interface ImageProvider {
  id: 'manual' | 'openai' | 'gemini' | 'mock';
  isConfigured(): boolean;                       // env key present
  estimateCost(op: ImageOperation): CostEstimate; // from configurable pricing
  generate(req: GenerateRequest): Promise<ImageResult>;
  refine?(req: RefineRequest): Promise<ImageResult>;  // targeted edit
}
```
- `manual`: no API; user imports a file created externally.
- Each candidate is produced by an **independent** call (QC Layer 2).
- Model names and prices come from settings, never hardcoded constants.

### TextProvider
Used for brief/concept/prompt generation and independent AI evaluation. AI
evaluation output is validated with Zod; if the model returns no score, no score
is stored (never fabricated).

### StorageAdapter
```ts
interface StorageAdapter {
  put(key: StorageKey, data: Buffer, meta): Promise<StoredFile>; // write-once
  get(key: StorageKey): Promise<Buffer>;
  exists(key: StorageKey): Promise<boolean>;
}
```
- Keys are server-generated (`<kind>/<yyyy>/<mm>/<cuid>.<ext>`); user filenames are
  never used as paths (prevents path traversal). Resolved paths are checked to stay
  inside the storage root.
- Write-once: no overwrite API. Originals stored byte-for-byte with SHA-256 checksum.
- Files are served only through an app route that checks access; `storage/` is not
  under `public/`.

### Budget guard (server)
Before any paid operation, in one DB transaction:
1. Load monthly budget and month-to-date ledger (estimated + actual).
2. Load project image-operation count vs limit (default 12).
3. Compute estimate from configured pricing; reject if it would exceed either.
4. Insert ledger row `ESTIMATED` with attempt number; execute; update to `ACTUAL`
   when the provider reports usage, otherwise keep `ESTIMATED`.

## 4. Data model (initial outline; finalised per phase)

| Entity | Purpose | Phase |
|---|---|---|
| `ProductLine` (enum) | six primary lines | 01 |
| `Tag` / `ArtworkTag` | secondary tags, overlaps | 01 |
| `Collection` | collection + DNA metadata (JSON) | 01 |
| `ReferenceArtwork` | library item: polarity (POSITIVE/NEGATIVE), style, golden flag + code | 01 |
| `ImageFile` | stored file: key, sha256, mime, width, height, bytes, original flag | 01 |
| `Evaluation` | evaluator type (AI / FOUNDER), scores, confidence, comment, rubric version; **AI and founder rows are separate and immutable** | 01 |
| `ValidationStatus` | sales / legal exclusivity / technical print: PENDING/PASSED/FAILED | 01 |
| `ExpertRule` | text, scope (product line, tags), source evaluation, versioned rows; status PROPOSED/CONFIRMED/ARCHIVED | 01 |
| `Rubric` / `RubricCriterion` | versioned per product line, weights sum to 100 | 01 |
| `DesignProject` | product line, theme, exact text, product type, requirements, mode, op limit | 02 |
| `DesignBrief` | Master Design Brief + prompt, versioned, retrieved knowledge refs | 02 |
| `ArtworkCandidate` / `ArtworkVersion` | parent/child versions, provider, model, attempt | 03 |
| `UsageLedger` | provider, model, op type, estimated, actual, status, project, attempt, month | 03 |
| `ProviderPricing`, `AppSettings` | configurable prices, budget, limits | 01/03 |
| `QcCheck` | layer (1–5), check, result, details | 04 |
| `Approval` | version, approver, decision, timestamp | 04 |
| `MasterArtwork` | immutable approved version reference, code, export metadata | 05 |
| `HandoverManifest` | Combo Image Factory export record | 05 |

### 4.1 As built in Phase 01

Phase 01 intentionally uses only five models: `ProductLine`, `ReferenceArtwork`,
`ExpertEvaluation`, `ExpertRule`, `ApplicationSetting`. The image file fields live on
`ReferenceArtwork` (no separate `ImageFile` table yet).

- **Evaluations** are append-only rows. `evaluatorType` is `FOUNDER` or `AI_HISTORICAL`,
  so AI and founder assessments are separate rows and neither overwrites the other.
  Scores are nullable `Int`; DB CHECK constraints enforce 0–100 and require both scores
  on `FOUNDER` rows.
- **Rules** are versioned as rows: `(ruleCode, version)` is unique and a partial unique index
  allows only one `isCurrent` row per `ruleCode`. Edit, approve, and archive each insert a new
  version. Statuses: `PROPOSED`, `CONFIRMED`, `ARCHIVED`. Many-to-many links connect rules to
  `ProductLine` and to source `ExpertEvaluation` rows.
- **Validation statuses** (sales, legal exclusivity, technical print) are `ValidationStatus`
  columns on `ReferenceArtwork`, all `PENDING` by default.
- **Settings** are key/JSON rows validated by Zod on read and write.
- Later phases add the remaining entities from the table above.

## 5. Knowledge retrieval (V1)

Deterministic metadata ranking. No vectors, no fine-tuning.
Score = product-line match + shared tags + style match + collection match +
Golden Reference boost + founder score. Only `CONFIRMED` rules feed prompts as rules;
`PROPOSED` rules may be shown to the user but are labelled as unconfirmed.

## 6. Security

- Env-based secrets validated by Zod at boot; `.env` git-ignored; `.env.example` committed.
- Uploads: allowlist PNG / JPEG / WebP (magic-byte check via Sharp metadata, not
  extension), configurable max size (default 30 MB), max pixel dimensions.
- Path-traversal safe storage keys; private file serving route.
- Approved versions immutable at DB level (no update path) and storage level (write-once).
- Basic access control (single shared password or simple auth) required before any
  shared deployment (Phase 05). Dev server bound to localhost.
- Backup: `pg_dump` + copy of `storage/`; documented in Phase 05.

## 7. Testing

- Vitest: domain logic (budget guard, limits, rubric weights, QC rules, Vietnamese
  text comparison with Unicode NFC normalisation, storage key safety).
- Playwright: critical flows per phase, against mock providers only.
- No test ever calls a paid API.

## 8. Environment note (inspected 2026-11-30)

Repository was empty. Node.js 26 and pnpm 10 available. PostgreSQL is **not**
installed locally; Docker Desktop is available, so Phase 01 provides a
`docker-compose.yml` with a single `postgres:16-alpine` service for local development
(this is just the database, not a microservice). Port **5433** is used because 5432 is
already taken by another Docker/WSL service on this machine.

Pinned versions (Phase 01): Next.js 16.4, React 19.3, Prisma 7.10.1 (stable; `latest`
resolved to an 8.0 release candidate, which was not used), TypeScript 6.0.3 (TS 7.0 was
avoided for Next.js type-check compatibility), Zod 4, Tailwind 4, Vitest 5, Playwright 1.65.
