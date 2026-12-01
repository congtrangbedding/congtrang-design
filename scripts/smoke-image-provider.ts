/**
 * LIVE (PAID) image provider smoke test — DISABLED BY DEFAULT. Exactly one request per run.
 *
 *   pnpm smoke:image -- --provider openai --model gpt-image-2.6-sunburst --max-cost-vnd 8000 --confirm-paid
 *   pnpm smoke:image -- --provider gemini --model gemini-3.1-flash-image --max-cost-vnd 5000 --confirm-paid
 *
 * Optional: --quality high|medium|low|xhigh|max (OpenAI) or 1K|2K|4K (Gemini), --long-edge 1536, --prompt-file <file>.
 *
 * What it does (and does not do):
 *  - Refuses to run without --confirm-paid, --model and --max-cost-vnd (your stated maximum for this one image).
 *  - Uses the server-side key from .env.local (never printed) and the official SDK.
 *  - Checks the model exists for your account first (models.retrieve / models.get: free metadata calls).
 *  - Sends ONE image request with no automatic retry, then saves the original image and the response
 *    metadata (request id, usage, parameters, duration — no keys) under backups/live-smoke/ (git-ignored).
 *  - Never writes to Supabase and never runs as part of the test suites.
 * The founder-approved test brief below is used unless --prompt-file is given.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { planSize } from "../src/modules/artwork/aspect";
import { geminiCapabilities, openaiCapabilities, usableModel } from "../src/modules/artwork/providers/capabilities";
import { GeminiImageProvider } from "../src/modules/artwork/providers/gemini";
import { OpenAIImageProvider } from "../src/modules/artwork/providers/openai";
import { ImageProviderError } from "../src/modules/artwork/providers/types";
import { validateCandidateImage } from "../src/modules/artwork/image";
import { loadScriptEnv } from "./lib/env";

export const TEST_BRIEF = [
  "Create one finished flat artwork image for a 60 × 40 cm rug, landscape 3:2, full-bleed, no mockup, no frame, no watermark.",
  "Subject: an adorable white baby goat holding a red lucky envelope, celebrating Vietnamese Tết.",
  "Palette: lucky red #B3121B, warm gold #D9A441, cream #FFF4D6, a touch of apricot-blossom yellow.",
  "EXACT TEXT (render exactly as written, keep every Vietnamese diacritic, no other words): \"Lộc về nhà\"",
  "Small \"HOMIES\" text at the bottom-right corner.",
  "Output: exactly one single artwork (no collage, no multiple panels).",
].join("\n");

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main() {
  const { args } = loadScriptEnv();
  const provider = arg(args, "provider");
  const model = arg(args, "model");
  const maxCost = Number(arg(args, "max-cost-vnd"));
  if (provider !== "openai" && provider !== "gemini") throw new Error("--provider openai|gemini is required.");
  if (!args.includes("--confirm-paid")) throw new Error("This makes ONE PAID request. Re-run with --confirm-paid after reading the cost note in docs/IMAGE_PROVIDER_SETUP.md.");
  if (!model) throw new Error("--model is required (no default model is assumed).");
  if (!Number.isFinite(maxCost) || maxCost <= 0) throw new Error("--max-cost-vnd <positive number> is required: your maximum accepted cost for this single image.");
  const key = provider === "openai" ? process.env.OPENAI_API_KEY?.trim() : process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new Error(`${provider === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"} is not set in .env.local.`);

  const cap = provider === "openai" ? openaiCapabilities(model) : geminiCapabilities(model);
  const refusal = usableModel(cap);
  if (refusal) throw new Error(`Model refused: ${refusal}`);
  console.log(`Provider: ${provider} · model: ${model} (${cap.status}: ${cap.note})`);

  // Model availability (free metadata call).
  try {
    if (provider === "openai") await new OpenAI({ apiKey: key, maxRetries: 0 }).models.retrieve(model);
    else await new GoogleGenAI({ apiKey: key }).models.get({ model });
    console.log("Model available for this API key: yes");
  } catch (e) {
    throw new Error(`Model not available for this API key: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
  }

  const quality = arg(args, "quality") ?? (provider === "openai" ? "high" : "1K");
  const size = planSize(cap, "3:2", Number(arg(args, "long-edge") ?? 1536));
  const promptFile = arg(args, "prompt-file");
  const prompt = promptFile ? await readFile(promptFile, "utf8") : TEST_BRIEF;
  console.log(`Parameters: size=${size.providerValue} (${size.note}) quality=${quality}`);
  console.log(`Maximum accepted cost (your input): ${maxCost.toLocaleString("vi-VN")} VND. Sending ONE request now…`);

  const p = provider === "openai" ? new OpenAIImageProvider(key, model) : new GeminiImageProvider(key, model);
  const started = Date.now();
  const outDir = path.resolve("backups", "live-smoke");
  await mkdir(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  try {
    const r = await p.generate({ prompt, size, quality, outputFormat: "png", references: [], timeoutMs: 180_000, slot: 1 });
    const durationMs = Date.now() - started;
    const ext = r.mimeType === "image/jpeg" ? "jpg" : r.mimeType === "image/webp" ? "webp" : "png";
    const file = path.join(outDir, `${stamp}-${provider}.${ext}`);
    await writeFile(file, r.data);
    let validation: unknown;
    try {
      const v = await validateCandidateImage(r.data);
      validation = { ok: true, width: v.width, height: v.height, format: v.format, sizeBytes: v.sizeBytes, sha256: v.sha256 };
    } catch (e) {
      validation = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    const meta = { provider, model: r.model, requestId: r.requestId, usage: r.usage, sentParams: r.sentParams, durationMs, validation, prompt, savedAs: path.basename(file), maxAcceptedCostVnd: maxCost };
    await writeFile(path.join(outDir, `${stamp}-${provider}.json`), JSON.stringify(meta, null, 2));
    console.log(`OK in ${(durationMs / 1000).toFixed(1)} s · request id: ${r.requestId ?? "(none returned)"}`);
    console.log(`Usage: ${r.usage ? JSON.stringify(r.usage) : "(not reported)"}`);
    console.log(`Validation: ${JSON.stringify(validation)}`);
    console.log(`Saved: backups/live-smoke/${path.basename(file)} (+ .json). Check the Vietnamese text by eye.`);
  } catch (e) {
    const err = e instanceof ImageProviderError ? e : null;
    const meta = { provider, model, error: err ? { code: err.code, message: err.message, detail: err.detail, possiblyCharged: err.possiblyCharged, outcomeUnknown: err.outcomeUnknown } : String(e), durationMs: Date.now() - started };
    await writeFile(path.join(outDir, `${stamp}-${provider}-error.json`), JSON.stringify(meta, null, 2));
    console.error(`FAILED: ${err ? `${err.code} — ${err.message} ${err.detail ?? ""}` : String(e)}`);
    if (err?.possiblyCharged) console.error("This request may have been billed. Check the provider dashboard. It was NOT retried.");
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
