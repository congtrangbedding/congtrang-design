# AI Budget Control

One **shared** monthly budget (`monthlyAiBudgetVnd`, default 2,000,000 VND, Asia/Ho_Chi_Minh calendar month) covers the
Creative Director (Phase 02), image generation and editing (Phase 03) and future quality evaluation. There are no separate
allowances.

## Ledger: `AiUsageLog`

Every provider operation has one row: provider, model, operation (`CONCEPTS`, `BRIEF`, `RULE_EXTRACTION`, `IMAGE_GENERATE`,
`IMAGE_EDIT`), project, unique request key, estimated cost, actual cost, tokens, status (`PENDING`, `SUCCEEDED`, `FAILED`,
`BLOCKED`), `costStatus` (`NONE`/`ESTIMATED`/`ACTUAL`) and `chargeAssumed`.

**Spent this month** = actual-or-estimated cost of rows that are
- `PENDING` (reserved, running or unknown outcome),
- `SUCCEEDED`, or
- `FAILED` with `chargeAssumed` (server error, invalid/empty output, timeout reconciled as charged).

Failures where the request never reached the provider (connection refused, missing key, limits) or was rejected before
processing (4xx) are not counted. Unknown cases count. Failed calls are never assumed to be free.

## Before execution (shown in Bước 3)

Provider, model, number of candidates, maximum cost per image and in total, project image cost so far, monthly budget left,
project operations left (default 12 image generation/edit operations per project), and storage. Paid runs need an explicit
confirmation tick.

## Server-side enforcement (SQL, one advisory lock)

`start_artwork_attempt` runs for every attempt just before the provider call. In one transaction it:
1. Refuses an attempt that is not `PENDING` (never sends twice).
2. Waits (no state change) if `imageConcurrencyLimit` attempts are already running.
3. Refuses if the project has used `maxImageOperationsPerProject` (`PROJECT_LIMIT`).
4. For paid providers, refuses when no maximum cost is configured, and blocks when spent + this reservation would exceed the
   budget. In that case a `BLOCKED` usage row is written and the attempt fails with `BUDGET_EXCEEDED`.
5. Otherwise inserts the `PENDING` reservation and marks the attempt `RUNNING`.

The lock serialises concurrent requests, so two simultaneous attempts cannot both pass a budget that only fits one
(integration-tested). `create_artwork_job` also checks the project operation limit (including other pending attempts) and
refuses duplicate request keys.

## After execution

`finish_artwork_attempt` records the reported tokens. The actual cost is computed from the configured token prices when every
needed price is set (`ACTUAL`); otherwise the estimate stays (`ESTIMATED`). Unknown outcomes keep their reservation until
`reconcile_artwork_attempt` (mandatory note; charged or not charged; optional actual VND).

## Manual provider

No API call and no usage row: API cost 0 VND. External subscriptions (ChatGPT Plus, Gemini Advanced) and labour are real costs
that the app does not track.

## Phase 04: visual evaluation and rule extraction

Same shared monthly budget; no separate allowance. Operations: `QUALITY_EVAL_OPENAI`, `QUALITY_EVAL_GEMINI`,
`QUALITY_EVAL_MOCK` (0 VND), `RULE_EXTRACTION_ARTWORK`. Paid evaluations need an explicit confirmation, then
`reserve_quality_usage`: an optional per-project ceiling (Cài đặt → Kiểm duyệt; BLOCKED `PROJECT_COST_LIMIT`) checked
under the same advisory lock as the monthly budget (`reserve_ai_usage`). Usage records provider, model, operation,
project, estimate, reservation, actual cost from tokens and outcome. Timeouts / network errors → FAILED with
`chargeAssumed = true` (still counted), never retried. Premium cross-check runs two sequential reservations; the
automatic quality loop also checks its own run ceiling before each image edit and evaluation.
