# AI Provider Configuration

> **Image generation (Phase 03)** has its own settings (Cài đặt → Tạo ảnh): see **docs/IMAGE_PROVIDER_SETUP.md**.
> The same server-side keys are used; the monthly budget is shared (docs/AI_BUDGET_CONTROL.md).

Phase 02 works fully **without** any paid provider (Mock for testing, Manual for real ChatGPT/Gemini use).
OpenAI and Gemini API execution are optional.

> **Status (2026-12-01):** no real provider has been configured or verified. Live AI integration is
> **pending**. The OpenAI/Gemini adapters are implemented with the official SDKs and unit-tested with
> simulated SDK clients only (no network, no cost).

## 1. API keys (server-side only)

Put keys in `.env.local` on the machine/host that runs the app (never in `NEXT_PUBLIC_` variables):

| Variable | Provider | Required |
|---|---|---|
| `OPENAI_API_KEY` | OpenAI (official `openai` SDK, Responses API + Structured Outputs) | only to use OpenAI |
| `GEMINI_API_KEY` | Google Gemini (official `@google/genai` SDK) | only to use Gemini |

Keys are read only in `src/modules/creative/providers/registry.ts` on the server. The UI receives only
"ready / not ready" status text. Never paste keys into chat, Git, or screenshots. Rotate a key if exposed.

## 2. Model and price (Cài đặt → Nhà cung cấp AI)

Nothing is hardcoded. For each provider enter:

- **Tên model**: copy the exact model identifier from the provider's current documentation
  (it must support structured JSON output; image input is used when available).
- **Giá input / output**: VND per 1,000,000 tokens, converted by you from the provider's current price list.

Missing model → provider "not ready". Missing price → paid requests are refused because the cost cannot be estimated.

Other settings: max output tokens per request (default 12,000; used for the worst-case estimate) and timeout
(default 120 s).

## 3. Cost control

- Before a paid run the server estimates cost (≈ characters/3 tokens + 1,500 tokens per image + max output tokens)
  and the founder must tick a confirmation box.
- `reserve_ai_usage` (SQL, atomic, advisory lock) then:
  rejects a reused request key (double-click), rejects an identical pending request (< 10 min),
  and **blocks** the request if month-to-date spend + estimate exceeds `monthlyAiBudgetVnd` (shared with Phase 03).
  Blocked attempts are logged as `BLOCKED`.
- After the call, actual cost = provider-reported tokens × configured price (`costStatus = ACTUAL`).
- Failed calls are logged `FAILED` with an error code; at most one SDK retry for transient errors; no loops.
- Month = calendar month in Asia/Ho_Chi_Minh. Usage is visible in Cài đặt and on Tổng quan.

## 4. Manual provider (no API key)

Step 3/4 → "Thủ công": copy the full instruction (+ JSON Schema), run it in ChatGPT or Gemini, attach the listed
reference images yourself, paste the JSON answer back. It is validated exactly like an API result.

## 5. First live test (recommended)

1. Set one provider (key + model + prices) and a small budget (e.g. 50,000 VND).
2. Create a test project, run concepts once, check the usage row (tokens, actual cost) in Cài đặt.
3. Compare the actual cost with the estimate; adjust prices or max output tokens if needed.

## 6. Release status (V1.0.0-rc.1)

| Provider | Creative (Phase 02) | Image (Phase 03) | Vision evaluation (Phase 04) |
|---|---|---|---|
| Manual | ✅ verified locally | ✅ verified locally | ✅ verified locally |
| Mock | test only | test only | test only |
| OpenAI | implemented, LIVE UNVERIFIED | implemented, LIVE UNVERIFIED | implemented, LIVE UNVERIFIED |
| Gemini | implemented, LIVE UNVERIFIED | implemented, LIVE UNVERIFIED | implemented, LIVE UNVERIFIED |

Cài đặt → Trạng thái vận hành shows CONFIGURED / NOT_CONFIGURED / LIVE_UNVERIFIED per provider (no key values).
Optional live checks (paid, founder authorisation each time): `pnpm smoke:image …` (one image), one Standard
evaluation in Artwork Studio Bước 6 with the cost confirmation, one concept run in Phát triển ý tưởng. VIEWER accounts
cannot reserve budget. Until verified, release Manual mode only (MANUAL_PRODUCTION_READY gate).

## 7. Reference DNA analysis (V1.0.1)

Uses the same vision providers, keys, model names and prices as Phase 04 evaluation (no extra configuration). Extra
operational limit: Cài đặt → Phân tích DNA tham chiếu → per-image ceiling (default 5,000 VND; a budget choice, not a
price). Usage rows: operation `DNA_ANALYSIS:<sha prefix>`, no project. Status: OpenAI / Gemini DNA **LIVE UNVERIFIED**;
Manual and Mock verified locally. Suggested live check after approval: one image, AI_STANDARD, one provider, compare the
recorded cost with the provider dashboard.

## 8. Hotfix 2026-12-01: OpenAI timeout and structured responses

Root causes found in the SUPPER-APP usage log (read-only):
1. "Provider rejected the request" (09:21 UTC): the OpenAI **text** model field contained an image model
   (`gpt-image-2.6-flare`) → HTTP 404 "does not exist or you do not have access". Configuration error, now reported as
   MODEL_NOT_FOUND with a precise message.
2. "Provider response timeout" (10:38 UTC, `gpt-6.2-sol`): the request ran 240.97 s = **two** 120 s attempts, because
   the creative adapter used SDK `maxRetries: 1` (a second, possibly billed, request), no `reasoning.effort` was sent
   (unknown default for GPT-6.2 Sol) and up to 12,000 output tokens were allowed. The failure was logged FAILED with
   `chargeAssumed = false`, so a possible charge was not counted in the budget.

Changes (all OpenAI/Gemini text and vision calls: concepts, briefs, rule extraction, vision evaluation, DNA analysis):
- One shared Responses call (`src/modules/creative/providers/openai-responses.ts`): `maxRetries: 0`, strict JSON
  Schema, `max_output_tokens`, `reasoning.effort` from Cài đặt (default `low`; `none` is not offered because GPT-6.2 Sol
  rejects it; "Không gửi" omits the parameter), `status: "incomplete"` handled (billed usage recorded, nothing saved),
  request id and duration captured. Gemini text calls: SDK retries disabled, `MAX_TOKENS` treated as incomplete.
- Deadlines: AI pages export `maxDuration = 300` (Vercel Hobby + Fluid Compute limit); provider timeout =
  min(Cài đặt, 240 s); the creative engine refuses to start a call when less than 30 s + 20 s reserve remain of the
  270 s application deadline.
- Error codes with Vietnamese messages: MODEL_NOT_FOUND, UNSUPPORTED_PARAMETER, AUTH, QUOTA, RATE_LIMIT, BAD_REQUEST,
  SAFETY, TIMEOUT, APP_TIMEOUT, NETWORK, EMPTY, INCOMPLETE, UNKNOWN; messages show HTTP status, provider code,
  parameter, request id and duration (keys redacted).
- Billing: ambiguous outcomes (timeout, network, unknown) stay PENDING with `UNKNOWN_OUTCOME`: the estimate counts in
  the monthly budget, an identical request is refused while pending, and a founder reconciles it in
  Cài đặt → Đối soát chi phí AI (charged + actual cost, or not charged). Rows still PENDING after 6 minutes (function
  cut off by the hosting limit) appear there too. Incomplete responses: FAILED + chargeAssumed + actual cost.
- Prompt: compact JSON context (no indentation) and "1–3 sentences per field"; validation unchanged (exactly 3
  concepts, exact Vietnamese texts).
- Live check (paid, manual only): `pnpm smoke:openai-text -- --model gpt-6.2-sol --reasoning low --input-vnd-per-1m
  52000 --output-vnd-per-1m 260000 --max-cost-vnd 1000 --confirm-paid`.

Recommended settings for GPT-6.2 Sol in Cài đặt: reasoning `low`, max output tokens 8000, timeout 240 s.

Live check result (founder-authorised, 2026-12-01): `gpt-6.2-sol`, `reasoning.effort = low`, Responses API + strict
JSON Schema, maxRetries 0 → model access OK, status completed in 5.8 s, 114 input / 48 output tokens (~19 VND), exact
Vietnamese text "Lộc Xuân Sum Vầy" returned unchanged. Request id `req_54170828b38b4a95b37df4934f69aeb8`. This verifies
the shared OpenAI text adapter and that GPT-6.2 Sol accepts `low`; a full CB11 concept run is still to be authorised.

## 9. JSON schema limits (2026-12-03)

Every exported JSON Schema is generated from the Zod schema that validates the answer (`toDocumentedJsonSchema`).
Manual exports keep all limits; provider calls use the same schema without string lengths (strict-mode compatibility)
and receive the per-field limits in the prompt (`schemaLimitsBlock`). Answers over a limit are rejected, never cut.
Regression test: `tests/unit/schema-sync.test.ts`.
