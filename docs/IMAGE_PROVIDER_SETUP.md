# Image Provider Setup

Sources (read 2026-12-01): OpenAI image generation guide, pricing, models and deprecations pages; Google AI Studio /
Gemini API image generation, models and pricing pages; type definitions of `openai` 7.65.0 and `@google/genai` 3.6.1.
Provider offerings change. Re-check the official pages before choosing a model or entering prices.

## 1. Keys (server-side only)

```
# .env.local (never committed; never NEXT_PUBLIC_)
OPENAI_API_KEY=...
GEMINI_API_KEY=...
```

Restart the app after changing keys. **Cài đặt → Tạo ảnh** shows only "configured / not configured", never the value.

## 2. OpenAI Image

| Item | Value |
|---|---|
| API | Images API via the official SDK: `images.generate`, and `images.edit` (used for edits and when reference images are attached) |
| Recommended models | `gpt-image-2.6-sunburst`, `gpt-image-2.6-flare` (OpenAI: "for new integrations") |
| Also current | `gpt-image-2.5-sunburst`, `gpt-image-2.5-flare` |
| Deprecated | `gpt-image-2` (shutdown 2027-02-10) |
| Shut down (refused by the app) | `gpt-image-1` (2026-10-23); `gpt-image-1.5`, `gpt-image-1-mini`, `chatgpt-image-latest` (2026-12-01); `dall-e-2/3` |
| Sizes | 2.5/2.6/2: custom `WIDTHxHEIGHT`, multiples of 16, ratio 1:3–3:1, edge ≤ 3840, 655,360–8,294,400 px. 3:2 → `1536x1024` exactly (default long edge 1536, configurable) |
| Quality | 2.5/2.6: low, medium, high, xhigh, max. 2: low, medium, high |
| Output | png (default), webp, jpeg |
| Reference/edit inputs | several images per edit (the SDK documents up to 16); `input_fidelity` is not sent (must be omitted for gpt-image-2; not documented for 2.5/2.6) |
| Usage | `usage.input_tokens_details.{text_tokens,image_tokens}`, `output_tokens` → actual cost |
| Pricing (USD, standard, per 1M tokens; 2.5/2.6/2) | text input 5.00, image input 8.00, image output 30.00. **Per-image prices for 2.5/2.6 are not published as a table** |
| Notes | complex prompts can take up to ~2 minutes; the organisation may need verification; moderation blocks return `moderation_blocked` |

## 3. Gemini Image

| Item | Value |
|---|---|
| API | `models.generateContent` via the official `@google/genai` SDK with `responseModalities: ["TEXT","IMAGE"]` and `imageConfig { aspectRatio, imageSize }`. Reference/edit images are sent as inline data. (Google's newer docs also show an Interactions API; the stable generateContent path is used and is verified by the live smoke test) |
| Current models | `gemini-3.1-flash-image`, `gemini-3-pro-image`, `gemini-nano-banana-2.1`, `gemini-3.1-flash-lite-image` (1K only) |
| Deprecated | `gemini-2.5-flash-image` (shutdown 2027-03-15) |
| Aspect ratios | 1:1, 2:3, **3:2**, 3:4, 4:3, 9:16, 16:9, 21:9 (3:2 is exact) |
| Image size | 1K / 2K / 4K (uppercase K) depending on model |
| Reference images | up to 14 (3.x flash/pro, nano-banana-2.1); 3 for 2.5-flash-image; lite is not optimised for many |
| Output | PNG inline data; all images carry a SynthID watermark |
| Usage | `usageMetadata.promptTokenCount`, `candidatesTokenCount` (+ thoughts) → actual cost |
| Pricing (USD, standard; per image) | 3.1-flash-image: 1K ≈ 0.067, 2K ≈ 0.101, 4K ≈ 0.151. 3-pro-image: 1K/2K ≈ 0.134, 4K ≈ 0.24. nano-banana-2.1: 1K ≈ 0.034, 2K ≈ 0.050, 4K ≈ 0.113. (From a summary of the pricing page; verify before use.) Thinking tokens are billed |

A model whose ID does not contain "image" (e.g. a text model) is refused as "not an image model". An unknown model gets a
conservative profile (1K, max 3 references) and a warning.

## 4. Prices in the app (VND; nothing is hardcoded)

**Cài đặt → Tạo ảnh**:

- **Chi phí TỐI ĐA mỗi ảnh (VND):** required for paid runs. This amount is reserved from the monthly budget before every call
  (estimate). Choose a conservative value for your model, quality and size. Example method: published per-image USD ×
  today's exchange rate × a safety margin. Without it, paid execution is refused.
- **Token prices (VND / 1M):** optional. When all are set and the provider reports usage, the actual cost is recorded
  (`costStatus = ACTUAL`); otherwise the estimate stays.

## 5. Capability rules enforced by the app

- Unsupported quality/size/ratio or too many reference images → refused before any call (`UNSUPPORTED`).
- Shut-down models → refused.
- If the exact ratio cannot be produced (e.g. a fixed-size model with 4:3), the nearest supported size is used only after
  you confirm, and the output must then be cropped or padded. It is never stretched.
- No SDK automatic retries (`maxRetries: 0`) to avoid duplicate charges.

## 6. Live smoke test (manual, paid, disabled by default)

```bash
pnpm smoke:image --provider openai --model gpt-image-2.6-sunburst --max-cost-vnd <your max> --confirm-paid
pnpm smoke:image --provider gemini --model gemini-3.1-flash-image --quality 1K --max-cost-vnd <your max> --confirm-paid
```

- Exactly one request per run. The model's availability is checked first (free metadata call). No automatic retry.
- Uses the HOMIES test brief in `scripts/smoke-image-provider.ts` (a baby goat with a red envelope, «Lộc về nhà», small HOMIES),
  or `--prompt-file`.
- Saves the original image and response metadata (request id, usage, parameters, duration; no keys) to
  `backups/live-smoke/` (git-ignored). It never writes to Supabase.
- Until it has been run successfully for a provider, that provider's live integration is **UNVERIFIED**.
