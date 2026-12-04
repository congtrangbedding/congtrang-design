# Architecture — HOMIES AI Design Studio V1.0 (Lean Premium)

## 1. Shape

A single Next.js App Router application (modular monolith) backed by **Supabase**
(managed PostgreSQL, Auth, Storage, RLS). No queues, no caches, no separate services,
nothing that depends on the founder's computer. Long-running AI calls (later phases) run
in server actions with explicit user triggers, timeouts and server-side limits.

```
Browser (Vietnamese UI, desktop-first)
   │  session cookie (Supabase Auth)
Next.js App Router
   ├── src/proxy.ts           refresh session; signed-out → /dang-nhap
   ├── app/dang-nhap          login (no public sign-up)
   ├── app/(studio)/…         seven nav items (Smart Template = Phase 06); layout calls requireMember()
   ├── server actions         Zod-validate → service(userClient, input)
   │
   ├── src/modules/           knowledge · settings · dashboard (Phase 01)
   │                          creative-director · studio · quality · library · budget (later)
   ├── src/providers/         ImageProvider / TextProvider (Phase 02+)
   ├── src/lib/storage/       SupabaseStorage (private buckets, signed URLs)
   └── src/lib/supabase/      user-scoped client (publishable key + session)
   │
Supabase
   ├── Postgres: tables + RLS (AppMember allowlist) + triggers + SECURITY INVOKER functions
   ├── Auth: email/password, sign-up disabled, users created by an admin
   └── Storage: homies-references (originals), homies-previews (WebP) — both private
```

### 1.1 Decision: Supabase SDK instead of Prisma (2026-11-30)

Phase 01 was first built with Prisma on a local Docker PostgreSQL. When Supabase was
approved, the data layer was moved to the Supabase SDK. Reasons:

- **RLS must actually protect the app's own queries.** Prisma connects with the database
  owner's password, which bypasses RLS, so security would rest only on application code.
  With the SDK, every query runs as the signed-in user, and the database refuses anything
  RLS does not allow (defence in depth: proxy → `requireMember()` → RLS).
- **No database password in the app.** The runtime needs only the URL + publishable key.
- **Serverless-friendly.** HTTPS API, no connection pooling to manage.

What was preserved: the exact table/column/enum names (migration 0 is the original Prisma SQL,
byte-for-byte, so local data maps 1:1), all UI components and pages, Zod schemas, image
validation, storage-key safety, the score CHECK constraints, and the behaviour covered by the
original tests (ported, plus new security tests). Transactions that Prisma ran in TypeScript
(code generation, rule versioning, Golden codes) are now PL/pgSQL functions, so each
operation is still atomic.

## 2. Five-phase Lean Premium architecture (confirmed)

| Phase | Name | Delivers | Modules |
|---|---|---|---|
| 01 | Foundation & HOMIES Knowledge | App shell, six-item nav, Supabase schema + RLS + Auth + private Storage, upload validation, reference library, evaluations, expert rules, Golden References, dashboard (real counts only), seed HM-EXP-0001 | 01, Dashboard, Settings (base) |
| 02 | AI Creative Director | Metadata retrieval, concept development, Master Design Brief, image prompt, TextProvider (mock + real), input control (QC L1) | 02 |
| 03 | Premium Artwork Engine | ImageProvider (manual/openai/gemini/mock), modes MANUAL/SINGLE/PREMIUM, candidates, versions, budget ledger + server limits, generation control (QC L2) | 03 |
| 04 | Quality Control & Approval | AI cross-check (L3), smart refinement loop (L4), final quality gate (L5), founder evaluation on candidates, approval workflow | 03 + quality |
| 05 | Master Artwork Library & Release | Immutable library, filters/search, versions, export, Combo Image Factory manifest, backup docs, basic access control, release checklist | 04 |

Each phase ends with lint, typecheck, tests, build, documented limitations and a
Git checkpoint. Phases never start automatically.

## 3. Key abstractions

### ImageProvider (as built in Phase 03: `src/modules/artwork/providers/`)
```ts
interface ImageProvider {
  id: 'MOCK' | 'OPENAI' | 'GEMINI';             // MANUAL = upload workflow, no provider object
  model: string | null; isPaid: boolean;
  notConfiguredReason: string | null;           // key/model missing, model shut down, not an image model
  capabilities: ImageCapabilities | null;       // sizes/ratios, qualities, max references, edit support, status
  generate(req: ImageGenerateRequest): Promise<ImageResult>;
  edit(req: ImageEditRequest): Promise<ImageResult>;
}
```
- Errors are structured (`ImageProviderError`: code, `possiblyCharged`, `outcomeUnknown`); never replaced by mock output.
- Costs: `cost.ts` (max per image from settings → reservation; token prices → actual). Details: docs/IMAGE_PROVIDER_SETUP.md.
- `manual`: no API; user imports a file created externally.
- Each candidate is produced by an **independent** call (QC Layer 2).
- Model names and prices come from settings, never hardcoded constants.

### VisionEvaluationProvider (Phase 04: `src/modules/quality/providers.ts`)

Mock, OpenAI (Responses API, image input, strict JSON schema, no retries), Gemini (`generateContent`, inline image,
JSON schema). Manual = export/import. Every request carries the actual candidate image; see AI_VISUAL_EVALUATION.md.

### TextProvider
Used for brief/concept/prompt generation and independent AI evaluation. AI
evaluation output is validated with Zod; if the model returns no score, no score
is stored (never fabricated).

### StorageAdapter
```ts
interface StorageAdapter {
  put(key, data, contentType?): Promise<void>;   // write-once
  get(key): Promise<Buffer>;
  exists(key): Promise<boolean>;
  removeUncommitted(key): Promise<void>;          // rollback of a failed upload only
  healthCheck(): Promise<boolean>;
}
interface SignedUrlStorage extends StorageAdapter {
  signedUrls(keys, expiresInSeconds, { download? }): Promise<Record<string, string>>;
}
```
- `SupabaseStorage` (runtime): buckets `homies-references` (originals, PNG/JPEG/WebP ≤ 30 MB)
  and `homies-previews` (WebP only, ≤ 5 MB), both **private**. Reads use short-lived signed URLs
  (30 min previews, 5 min original downloads). Moving to another object store later only needs
  a new adapter.
- Keys are server-generated (`references/<yyyy>/<mm>/<uuid>.<ext>`, previews
  `…/<uuid>-thumb.webp`, `…/<uuid>-preview.webp`); user filenames are never used as paths.
- Write-once: uploads use `upsert: false` and the bucket has **no UPDATE policy**. DELETE is
  allowed only for objects no database row references, so a stored original can never be removed
  or replaced by the app.
- Previews: Sharp, auto-rotated, 640 px (q76) and 1600 px (q82) WebP. Originals untouched.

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

### 4.1 As built in Phase 01 (Supabase)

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
- **Supabase additions:** UUID text id defaults, `timestamptz`, `updatedAt` trigger,
  `previewKey` / `thumbKey` / `previewSizeBytes` columns, unique `sha256`, and the `AppMember` table.
- Code generation (HM-EXP-NNNN, HM-RULE-NNNN, HM-GOLDEN-<LINE>-NNN) uses transaction-scoped
  advisory locks in private-schema functions.
- Later phases add the remaining entities from the table above.

### 4.2 As built in Phase 02 (additive migration)

| Table | Purpose |
|---|---|
| `ProductLine` (+4 columns) | founder-editable profile: style, target customer, positioning, restrictions |
| `EvaluationRubric` | per-product-line rubric versions (Seasonal v0.1 only) |
| `DesignProject` | request form; `HM-PRJ-NNNN`; exact texts (count = artworkCount, DB-checked); curated context ids |
| `CreativeContextSnapshot` | immutable record of the knowledge sent for each generation |
| `CreativeRun` | each AI/mock/manual run (SUCCEEDED/FAILED), immutable |
| `CreativeConcept` | concepts; content immutable, only decision fields change; founder edits are new rows |
| `DesignBrief` | versioned brief (one current per project; DRAFT→APPROVED; immutable otherwise) |
| `ArtworkPlan` | one row per required artwork per brief version (design code, exact text from the project) |
| `GenerationPrompt` | one prompt per artwork × target |
| `AiUsageLog` | budget ledger shared with Phase 03 (estimated/actual cost, tokens, status, unique request key) |
| `RuleProposal` | AI rule-extraction metadata; the rule itself is a PROPOSED `ExpertRule` |

Workflow functions (SECURITY INVOKER, one transaction each): `reserve_ai_usage`, `complete_ai_usage`,
`ai_usage_month`, `save_concept_run`, `record_failed_run`, `select_concept`, `reject_concepts`,
`save_concept_edit`, `save_brief_version`, `save_brief_run`, `approve_brief`, `save_generation_prompts`,
`save_rule_proposals`. Details: docs/AI_CREATIVE_DIRECTOR.md.

### 4.3 As built in Phase 03 (additive migration `20261202090000` + seed `20261202090100`)

| Table | Purpose |
|---|---|
| `ArtworkContextConfirmation` | immutable founder confirmation per artwork plan (snapshot of exact text, format, brief fields, prompts, references, typography mode); only for the current APPROVED brief (trigger) |
| `ArtworkGenerationJob` | one request (mode, counts, unique request key, estimated cost); status derived from attempts |
| `ArtworkGenerationAttempt` | one provider call: params, prompt snapshot, references, status, usage link, request id, error, `possiblyCharged`, retry link, recovery ref |
| `ArtworkCandidate` | one independent candidate per successful attempt or manual import; `…-A01-C01`; decision status, favourite, current version |
| `ArtworkVersion` | immutable versions with parent lineage, kind, storage keys, sha256, dimensions, prompt/instructions/derivation |
| `ArtworkRefinementRequest` | instructions + base version + method + result |
| `ArtworkSelectionEvent` | append-only founder decisions (reason, blind flag) |
| `ArtworkTechnicalCheck` | basic technical validation per version (PASSED/WARNING/FAILED + items) |

Plus: `AiUsageLog.chargeAssumed`; shared spend `private.ai_spent_month()` (reservations + successes + possibly-charged failures)
used by `reserve_ai_usage` and `ai_usage_month`; private bucket `homies-candidates`; functions `create_artwork_job`,
`start_artwork_attempt`, `finish_artwork_attempt`, `skip_artwork_attempt`, `mark_stale_artwork_attempts`,
`reconcile_artwork_attempt`, `cancel_artwork_job`, `retry_failed_artwork_attempts`, `save_artwork_version`,
`artwork_candidate_action`, `homies_storage_usage`. Settings seeded: `imageConcurrencyLimit` 2, `imageAttemptStaleMinutes` 15,
`storageQuotaMb` 1024, `storageWarningPercents` [70,85,95]. Details: docs/PREMIUM_ARTWORK_ENGINE.md, docs/ARTWORK_VERSIONING.md,
docs/AI_BUDGET_CONTROL.md, docs/STORAGE_MANAGEMENT.md.

### 4.4 As built in Phase 04 (additive migration `20261203090000` + seed `20261203090100`)

| Table | Purpose | Mutability |
|---|---|---|
| `ArtworkQcReport` | deterministic QC of one version, measured values + SHA-256 of the bytes read | immutable |
| `ArtworkHumanCheck` | EXACT_TEXT / SIGNATURE / VISUAL_DEFECTS confirmations (latest counts) | immutable, append-only |
| `ArtworkAiEvaluation` | AI / manual / mock evaluation of one version: scores, criteria, result, knowledge context, usage | immutable |
| `FounderArtworkEvaluation` | founder assessment of one version (founder role only) | immutable, append-only |
| `ArtworkPairwisePreference` | blind A/B preference with reason | immutable |
| `QualityLoopRun` | optional bounded automatic refinement (≤ 2 cycles) | status/cycles only, guarded |
| `ArtworkApproval` | version-specific approval (gate trigger; founder only) | ACTIVE → REVOKED only |
| `CollectionApproval` | combo / collection approval (all artworks approved + checklist) | ACTIVE → REVOKED only |
| `GoldenPromotion` | approved version promoted to Golden Reference | immutable |

Also: `ReferenceArtwork.sourceArtworkVersionId`, `RuleProposal.sourceArtworkEvaluationIds` + `details`, founder-only
status updates of `EvaluationRubric` (criteria immutable). Functions: `is_app_founder`, `approval_gate`,
`approve_artwork_version`, `revoke_artwork_approval`, `approve_collection`, `promote_to_golden`, `create_rubric_version`,
`set_rubric_status`, `save_artwork_rule_proposals`, `reserve_quality_usage`; `app_health` reports `phase04`.
Code: `src/modules/quality/*` (see CLAUDE.md). Details: HOMIES_QUALITY_CONTROL.md, AI_VISUAL_EVALUATION.md,
APPROVAL_WORKFLOW.md, QUALITY_LOOP.md, FOUNDER_ALIGNMENT.md.

### 4.5 As built in Phase 05 (additive migration `20261204090000`)

Tables `MasterCollection`, `MasterArtwork`, `MasterArtworkEvent`, `ArtworkExportEvent` (RLS: members read, founders
write; events immutable); `private."IdentifierCounter"` for atomic codes. Trigger `ArtworkApproval_library` creates or
re-points the master on approval and clears it on revocation. Functions `update_master_metadata`,
`set_master_print_status`, `archive_master_artwork`, `record_export`, `is_app_writer`, `app_role`; `AppMember.role` gains
VIEWER and every member-write policy now requires a writer (FOUNDER/EDITOR); settings, product-line profiles, founder
reference evaluations and rule confirmation are founder-only. `homies_storage_usage` adds approved / rejected bytes;
`app_health` reports `phase05` and checks RLS on every public table.
Code: `src/modules/library/` (`library.ts`, `manifest.ts`, `zip.ts`, `print-spec.ts`, `settings.ts`), UI `src/app/(studio)/kho/*`.

## 5. Knowledge retrieval (V1)

Deterministic metadata ranking. No vectors, no fine-tuning.
Score = product-line match + shared tags + style match + collection match +
Golden Reference boost + founder score. Only `CONFIRMED` rules feed prompts as rules;
`PROPOSED` rules may be shown to the user but are labelled as unconfirmed.

## 6. Security

- **Auth:** Supabase email/password. Public sign-up disabled (dashboard setting + `enable_signup=false`
  locally). Accounts are created by an admin. No sign-up UI exists.
- **Authorisation:** `AppMember` allowlist. `public.is_app_member()` (SECURITY DEFINER, stable)
  is used by every RLS policy. Authenticated non-members see nothing.
- **RLS:** enabled on all 8 public tables; `anon` has no table privileges; no DELETE privilege
  for app users anywhere. App users may insert only `FOUNDER` evaluations.
- **History protection (triggers, apply to every role):** evaluations append-only; rule versions
  immutable (only `isCurrent true→false`); uploaded-original fields frozen; uploaded references undeletable.
- **Defence in depth:** `src/proxy.ts` (redirect) → `requireMember()` in every page/action → RLS.
- **Keys:** the app uses only the publishable key. The secret key is read only by `scripts/`.
  `pnpm supabase:check` refuses a secret key placed in a `NEXT_PUBLIC_` variable.
- **Uploads:** content-validated with Sharp (format, dimensions, full decode), size-capped, SHA-256
  duplicate check; bucket MIME allowlists and size limits enforce the same server-side.
- **Search:** a parameterised SQL function (no user input in PostgREST filter strings).
- **Health endpoint:** public, returns booleans/counts only.
- **Backups:** Supabase Free has no automatic backups → manual dumps (docs/SUPABASE_SETUP.md).

## 7. Testing

- Vitest unit: validation, image checks, storage keys.
- Vitest integration: against the **local Supabase stack** (Docker), signed in as real test users:
  seed data, uploads + previews + signed URLs, evaluations, rule versioning, settings, and an
  RLS/storage security suite (anon, non-member, overwrite/delete attempts, public-URL access, sign-up).
  A mutation check (temporarily disabling RLS) confirmed the security suite fails when it should.
- Playwright: production build against the local stack, including login/logout and non-member refusal.
- Tests refuse non-localhost Supabase URLs. No test ever calls a paid API.

## 8. Environment note (inspected 2026-11-30)

- Node.js 26, pnpm 10, Docker Desktop. Supabase CLI 3.4 is a dev dependency.
- Local Supabase stack project id `homies-design-studio` on ports 54320–54329 (another
  project's stack on this machine uses 5532x; untouched). Realtime, edge functions and
  analytics are disabled locally (not used).
- Legacy Docker PostgreSQL `homies-db` (port 5433) is kept, unchanged, for data migration only.
- Pinned versions: Next.js 16.4, React 19.3, @supabase/supabase-js 2.119, @supabase/ssr 0.12,
  TypeScript 6.0.3, Zod 4, Tailwind 4, Vitest 5, Playwright 1.65.
