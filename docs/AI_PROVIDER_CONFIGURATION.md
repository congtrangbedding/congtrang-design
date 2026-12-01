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
