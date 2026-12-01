# Premium Artwork Engine (Phase 03)

Turns an **approved** Master Design Brief (Phase 02) into real, individual Master Artwork **candidates**.
Nothing produced here is an approved Master Artwork: final approval, AI visual scoring and the quality gate are Phase 04.

## Workflow (Artwork Studio, `/studio`)

| Step | What happens | Where |
|---|---|---|
| 1 | Choose a project whose current brief is APPROVED | `/studio` |
| 2 | Confirm, per artwork plan: exact Vietnamese text, ratio + cm size, story, style, composition, palette, main character, brand signature, image references, typography mode. Stored as an immutable `ArtworkContextConfirmation` snapshot | `?buoc=2` |
| 3 | Choose mode and see the estimate before any execution: provider, model, count, maximum cost, project cost so far, monthly budget left, project operations left, storage | `?buoc=3` |
| 4 | Generate (bounded steps, early stop) or import manually; follow attempts, retry failed ones, reconcile unknown outcomes, recover stored results | `?buoc=4` |
| 5 | Compare (gallery, side-by-side, blind mode, full-screen zoom), refine, text layer, HOMIES signature, crop/pad, favourite / shortlist / reject / archive, **Chuyển kiểm duyệt** (hand-off to Phase 04) | `?buoc=5` |

Combo / collection projects show one tab per artwork plan (`…-A01`, `…-A02`, …). Each plan has its own confirmation,
prompt, candidates, versions and status. Expected vs actual coverage is shown at the top, and missing artworks stay listed
until they have a candidate.

## Modes

| Mode | API call | Default | Notes |
|---|---|---|---|
| A — Manual | none | — | Export the approved prompt (ChatGPT / Gemini variant, same typography rules), download authorised references, upload one or more results. API cost recorded as 0 VND; subscriptions and labour are not counted |
| B — Single provider | OpenAI **or** Gemini (or Mock for testing) | 3 candidates | 1–6 per request |
| C — Premium competition | OpenAI **and** Gemini | 2 + 2 | Max 6 in total. Both receive the same requirement block; only provider framing/parameters differ |

There is no guarantee that one provider outperforms the other. Early stopping: press **Dừng** at any time. Attempts not
yet sent are cancelled; finished results are kept.

## Execution strategy (deployment-compatible)

- There is no background worker and no queue (no Redis/BullMQ). Jobs and attempts are rows in PostgreSQL.
- The browser drives execution. Each **step** is one server action that runs at most `imageConcurrencyLimit` (default 2)
  provider calls and then returns. The page calls the next step until nothing is pending or the founder stops.
- Nothing continues after the page is closed. An attempt left `RUNNING` (e.g. the request was killed mid-call) becomes
  `UNKNOWN_PROVIDER_STATUS` after `imageAttemptStaleMinutes` (default 15). It keeps its budget reservation and must be
  **reconciled** by the founder (it is never resent automatically).
- Each step must finish within the host's request time limit. With the default 180 s provider timeout and 2 parallel
  calls, a step lasts ≤ ~3 minutes. Node servers (local, VPS) are fine. Serverless hosts with short limits need the timeout
  lowered or a different host; to be decided with hosting (Phase 05).

## Job and attempt states

Job: `PENDING`, `RUNNING`, `SUCCEEDED`, `PARTIALLY_SUCCEEDED`, `FAILED`, `CANCELLED`, `UNKNOWN_PROVIDER_STATUS`
(derived from its attempts).

Attempt: `PENDING → RUNNING → SUCCEEDED | FAILED | UNKNOWN_PROVIDER_STATUS | RECOVERY_PENDING`, or `PENDING → CANCELLED`.

- **Idempotency:** every job has a unique request key (one per rendered form), so a double submit is refused. Each attempt
  reserves budget with key `attempt:<id>`. An attempt that is not `PENDING` is never sent again.
- **Retry failed only:** creates a new attempt linked by `retryOfAttemptId` for each `FAILED` attempt, at most once per
  failure. Succeeded, cancelled and unknown attempts are never retried.
- **Unknown outcome:** a timeout or connection loss after sending → `UNKNOWN_PROVIDER_STATUS`, reservation kept.
  Reconciliation (with a mandatory note) records whether the provider charged.

## Paid result safety (recovery)

When a provider returns an image:

1. The image is validated (real decode, size limits).
2. A **local safety copy** is written to `.homies-recovery/` (git-ignored).
3. The attempt is marked `RECOVERY_PENDING` and its usage is recorded as charged.
4. The original and the preview are uploaded, the technical check runs, and the version is saved. Then the attempt becomes
   `SUCCEEDED` and the safety copy is deleted.

If step 4 fails (storage outage, quota), the attempt stays `RECOVERY_PENDING`. The page offers **Khôi phục**, which stores the
safety copy without calling the API again. On a host without a persistent disk, the safety copy may not survive a restart.
That case is reported as unrecoverable; the API is still not called again.

## Vietnamese typography

- **Mode A (AI artistic text):** the prompt pins the exact NFC text and allows no other words except HOMIES. The founder
  must check the rendered text by eye; the AI cannot verify it in Phase 03.
- **Mode B (controlled text layer):** the prompt tells the provider not to draw any text and to leave a calm area for it.
  The exact text is then rendered deterministically with Sharp/Pango as a separate derivative version. The wording must equal
  the approved exact text (only line breaks may differ). Glyph coverage is verified from the font's cmap before rendering,
  so a missing glyph is refused, never silently replaced by another font. Settings: font, size, colour, alignment,
  position, line spacing, maximum width, outline.
- Fonts (bundled, `assets/fonts/`, SIL Open Font License 1.1, commercial use allowed): Be Vietnam Pro
  ExtraBold/Bold/SemiBold and Lobster. All cover the full Vietnamese alphabet (unit-tested).

## HOMIES signature

Plain text "HOMIES" (no invented logo, no slogan), bottom-right by default, with configurable size, colour and safe margin.
You preview it first, then must confirm the image has no HOMIES text yet. A second signature in the same version lineage is
refused by the database. It is stored as a new derivative version; the original is untouched.

## Technical validation (basic)

Each version runs these checks: actual format by decoding (PNG/JPEG/WebP), full decode, file size (≤ 30 MB), dimensions
(512–8192 px, ≤ 40 MP), orientation, aspect ratio vs plan (≤ 1 % passes; 1–10 % warns; more, or the wrong orientation, fails),
transparency, EXIF rotation, and effective DPI at the physical size (information only). A version that **fails** cannot be
handed to review. Nothing is ever called "print-ready"; supplier validation comes later.

## Out of scope (Phase 03)

AI aesthetic/commercial scoring, an autonomous quality loop, final approval and the approved library are not built here
(Phases 04–05). Neither are publishing, LoRA, vector search, GPU infrastructure, Redis/BullMQ and microservices (outside V1.0).
