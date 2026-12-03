/**
 * AI Auto Brief (V1.2, optional): ONE structured request proposing every creative field of the brief from a product
 * line and a short business objective. Reuses the Creative Director execution path (estimate → explicit cost
 * confirmation → reserve_ai_usage → one call → validation; unknown outcomes stay PENDING for reconciliation).
 * Results are editable proposals only (never auto-approved), stored immutably in CreativeAutoBrief, which is also the
 * cache (same input + provider/model/version + catalog version → reused, no new call).
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";
import { InvalidAiOutputError, parseJsonOutput } from "./validate";
import { getAiSettings } from "./ai-settings";
import { estimateCostVnd } from "./cost";
import { execute, pricingFor, type EngineDeps, type ExecutableProvider } from "./engine";
import { createProvider } from "./providers/registry";
import { schemaLimitsBlock, toDocumentedJsonSchema, toProviderJsonSchema } from "./schemas";
import { catalogVersion, listCatalog } from "./catalog";
import { relatedOptions } from "./brief-options";
import { describeIssues, parseManualJson } from "@/modules/dna/manual-json";

export const AUTO_BRIEF_VERSION = "auto-brief-1.0";

const t = (max: number) => z.string().max(max);
export const autoBriefSchema = z.object({
  projectTitle: t(120),
  collection: t(120).nullable(),
  themeName: t(120),
  targetCustomers: z.array(t(80)).max(6),
  primaryStyle: t(80),
  secondaryStyles: z.array(t(80)).max(3),
  palette: z.object({ name: t(60), hex: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/)).min(3).max(6) }),
  characters: z.array(t(60)).max(6),
  motifs: z.array(t(60)).max(8),
  messages: z.array(z.object({ text: t(60), language: z.enum(["VI", "EN"]) })).max(6),
  emotionalDirection: t(80),
  positioning: t(80),
  creativeRationale: t(400),
  limitations: z.array(t(200)).max(3),
});
export type AutoBrief = z.infer<typeof autoBriefSchema>;
export const AUTO_BRIEF_JSON_SCHEMA = toProviderJsonSchema(autoBriefSchema);
export const AUTO_BRIEF_DOCUMENTED_SCHEMA = toDocumentedJsonSchema(autoBriefSchema);

export const autoBriefInputSchema = z.object({
  productLine: z.enum(PRODUCT_LINE_CODES, { error: "Chọn dòng sản phẩm." }),
  objective: z.string().trim().min(3, "Nhập chủ đề hoặc mục tiêu kinh doanh (ví dụ: Phát triển thảm Giáng sinh 2027).").max(300),
  restrictions: z.string().trim().max(500).default(""),
  creativeFreedom: z.string().trim().max(40).default("AI"),
  positioning: z.string().trim().max(80).default(""),
  referenceTitle: z.string().trim().max(160).default(""),
});
export type AutoBriefInput = z.input<typeof autoBriefInputSchema>;

const SYSTEM = `You help HOMIES (Vietnamese home-textile brand: printed rugs and mats) prepare a design brief for a user with no design experience.
Return ONE JSON object proposing every creative field. Rules:
- Prefer names from the provided HOMIES catalog options; you may propose new ones when clearly better.
- Market statements are hypotheses: no sales data, no verified trends, no "hot trend" claims, no legal exclusivity.
- Do not copy external artworks. Do not invent collection codes or SKUs; collection is a name or null.
- messages: short exact texts the user can choose; Vietnamese with correct diacritics, or English. Never translate the user's own wording.
- Write descriptions in Vietnamese (style / palette names may stay in English).`;

function hashInput(i: z.output<typeof autoBriefInputSchema>) {
  return createHash("sha256").update(JSON.stringify(i)).digest("hex");
}

async function buildPrompt(client: HomiesClient, input: z.output<typeof autoBriefInputSchema>) {
  const catalog = await listCatalog(client);
  const names = (cat: Parameters<typeof relatedOptions>[1]) => relatedOptions(catalog, cat, { productLine: input.productLine }).slice(0, 15).map((o) => o.nameVi);
  const ctx = {
    input,
    catalog: {
      themes: names("DESIGN_THEME"),
      customers: names("TARGET_CUSTOMER"),
      styles: names("DESIGN_STYLE"),
      palettes: relatedOptions(catalog, "COLOR_PALETTE", { productLine: input.productLine }).slice(0, 8).map((o) => ({ name: o.nameVi, hex: o.attributes.hex ?? [] })),
      characters: names("CHARACTER"),
      motifs: names("DECORATIVE_MOTIF"),
    },
  };
  return { system: SYSTEM, user: `CONTEXT (JSON):\n${JSON.stringify(ctx)}\n\nTASK: Propose the complete brief.\n\n${schemaLimitsBlock(autoBriefSchema)}` };
}

export function mockAutoBrief(input: { objective: string }): AutoBrief {
  return {
    projectTitle: `MOCK — ${input.objective}`.slice(0, 120),
    collection: null,
    themeName: "Giáng sinh",
    targetCustomers: ["Gia đình trẻ", "Khách trang trí nhà theo mùa vụ"],
    primaryStyle: "Kawaii Christmas",
    secondaryStyles: ["Modern Illustration"],
    palette: { name: "Classic Christmas", hex: ["#B3121B", "#1E5631", "#D4AF37", "#FFFFFF"] },
    characters: ["Gấu Giáng sinh"],
    motifs: ["Cây thông", "Bông tuyết"],
    messages: [{ text: "Merry Christmas", language: "EN" }],
    emotionalDirection: "Ấm áp",
    positioning: "Tầm trung chất lượng",
    creativeRationale: "MOCK — dữ liệu thử nghiệm, không phải đề xuất AI thật.",
    limitations: ["MOCK — không phải AI thật."],
  };
}

function validate(raw: unknown): AutoBrief {
  const p = autoBriefSchema.safeParse(raw);
  if (!p.success) throw new InvalidAiOutputError(`Đề xuất AI không đúng cấu trúc: ${describeIssues(p.error, 4).join("; ")}`);
  return { ...p.data, messages: p.data.messages.map((m) => ({ ...m, text: m.text.normalize("NFC") })) };
}

async function configKey(client: HomiesClient, provider: string, model: string | null) {
  return `${provider}:${model ?? "-"}:${AUTO_BRIEF_VERSION}:catalog-${await catalogVersion(client)}`;
}

export async function estimateAutoBrief(client: HomiesClient, rawInput: AutoBriefInput, providerId: ExecutableProvider, deps: EngineDeps = {}) {
  const input = autoBriefInputSchema.parse(rawInput);
  const settings = await getAiSettings(client);
  const provider = (deps.providerFactory ?? createProvider)(providerId, settings);
  const p = await buildPrompt(client, input);
  const e = provider.isPaid ? estimateCostVnd(pricingFor(settings, providerId), { promptChars: p.system.length + p.user.length, images: 0, maxOutputTokens: Math.min(settings.maxOutputTokens, 2500) }) : { costVnd: 0 };
  const key = await configKey(client, providerId, provider.model);
  const cached = await client.from("CreativeAutoBrief").select("id, createdAt").eq("inputHash", hashInput(input)).eq("configKey", key).eq("status", "COMPLETED").limit(1);
  return { provider: providerId, model: provider.model, isPaid: provider.isPaid, ready: !provider.notConfiguredReason && e !== null, note: provider.notConfiguredReason ?? (e ? null : "Chưa nhập giá token trong Cài đặt."), costVnd: e?.costVnd ?? null, requestCount: 1, cachedAt: cached.data?.[0]?.createdAt ?? null };
}

export async function runAutoBrief(client: HomiesClient, args: { input: AutoBriefInput; providerId: ExecutableProvider; requestKey: string; confirmPaid: boolean }, deps: EngineDeps = {}) {
  const parsed = autoBriefInputSchema.safeParse(args.input);
  if (!parsed.success) throw new DomainError(parsed.error.issues[0]?.message ?? "Thông tin chưa hợp lệ.");
  const input = parsed.data;
  const settings = await getAiSettings(client);
  const provider = (deps.providerFactory ?? createProvider)(args.providerId, settings);
  const key = await configKey(client, args.providerId, provider.model);
  const inputHash = hashInput(input);
  const cached = await client.from("CreativeAutoBrief").select("*").eq("inputHash", inputHash).eq("configKey", key).eq("status", "COMPLETED").order("createdAt", { ascending: false }).limit(1);
  if (cached.data?.[0]) return { id: cached.data[0].id, result: cached.data[0].result as unknown as AutoBrief, cached: true, provider: args.providerId, model: cached.data[0].model };
  const save = async (row: { status: "COMPLETED" | "INCOMPLETE"; result?: AutoBrief; reason?: string; usageLogId: string | null; model: string | null }) => {
    const { data, error } = await client
      .from("CreativeAutoBrief")
      .insert({ provider: args.providerId, model: row.model, promptVersion: AUTO_BRIEF_VERSION, configKey: key, inputHash, input: input as never, status: row.status, result: (row.result ?? {}) as never, incompleteReason: row.reason?.slice(0, 1000) ?? null, usageLogId: row.usageLogId })
      .select("id")
      .single();
    if (error) throw toDomainError(error);
    return data!.id;
  };
  const r = await execute({
    client,
    providerId: args.providerId,
    settings: { ...settings, maxOutputTokens: Math.min(settings.maxOutputTokens, 2500) },
    deps,
    operation: `AUTO_BRIEF:${inputHash.slice(0, 16)}`,
    projectId: null,
    requestKey: args.requestKey,
    confirmPaid: args.confirmPaid,
    build: async () => ({ ...(await buildPrompt(client, input)), images: [], schemaName: "homies_auto_brief", jsonSchema: AUTO_BRIEF_JSON_SCHEMA, mock: () => mockAutoBrief(input), snapshotId: null }),
    validate,
    onFailure: async (usageId, _s, p, message) => {
      await save({ status: "INCOMPLETE", reason: message, usageLogId: usageId, model: p.model });
    },
  });
  const id = await save({ status: "COMPLETED", result: r.value, usageLogId: r.usageId, model: r.model });
  return { id, result: r.value, cached: false, provider: args.providerId, model: r.model };
}

/** Manual mode: prompt + documented schema for ChatGPT / Gemini (no paid API call). */
export async function manualAutoBriefPackage(client: HomiesClient, rawInput: AutoBriefInput) {
  const input = autoBriefInputSchema.parse(rawInput);
  const p = await buildPrompt(client, input);
  return `${p.system}\n\n${p.user}\n\nTrả về DUY NHẤT một đối tượng JSON đúng schema sau:\n${JSON.stringify(AUTO_BRIEF_DOCUMENTED_SCHEMA)}`;
}

export async function importAutoBrief(client: HomiesClient, args: { input: AutoBriefInput; rawJson: string; source: string }) {
  const input = autoBriefInputSchema.parse(args.input);
  const raw = parseManualJson(args.rawJson);
  const p = autoBriefSchema.safeParse(raw);
  if (!p.success) throw new InvalidAiOutputError(`JSON không đúng cấu trúc đề xuất yêu cầu: ${describeIssues(p.error).join("; ")}. Nội dung bạn dán được giữ nguyên để sửa.`);
  const result = validate(p.data);
  const row = assertOk(
    await client
      .from("CreativeAutoBrief")
      .insert({ provider: "MANUAL", model: args.source.slice(0, 80) || null, promptVersion: AUTO_BRIEF_VERSION, configKey: `MANUAL:${AUTO_BRIEF_VERSION}:${Date.now()}`, inputHash: hashInput(input), input: input as never, status: "COMPLETED", result: result as never })
      .select("id")
      .single(),
  );
  return { id: row.id, result };
}

export { parseJsonOutput };
