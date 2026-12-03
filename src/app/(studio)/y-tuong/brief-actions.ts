"use server";

import { revalidatePath } from "next/cache";
import { hasRole, requireMember } from "@/lib/auth";
import { estimateAutoBrief, importAutoBrief, manualAutoBriefPackage, runAutoBrief, type AutoBrief, type AutoBriefInput } from "@/modules/creative/auto-brief";
import { createOption, discoverOptions, memorySuggestions, setOptionStatus, updateOption, type MemorySuggestion, type OptionInput } from "@/modules/creative/catalog";
import type { ExecutableProvider } from "@/modules/creative/engine";
import { InvalidAiOutputError } from "@/modules/creative/validate";
import { DomainError } from "@/modules/knowledge/errors";

type R<T> = { ok: true; data: T; message?: string } | { ok: false; message: string };
const PROVIDERS: ExecutableProvider[] = ["OPENAI", "GEMINI", "MOCK"];

function fail(e: unknown): { ok: false; message: string } {
  if (e instanceof DomainError || e instanceof InvalidAiOutputError) return { ok: false, message: e.message };
  if (e instanceof Error && e.name === "ZodError") return { ok: false, message: "Thông tin chưa hợp lệ." };
  console.error("[brief] unexpected error", e instanceof Error ? e.message : e);
  return { ok: false, message: "Lỗi không mong muốn. Các lựa chọn của bạn được giữ nguyên." };
}
async function writer() {
  const ctx = await requireMember();
  if (!hasRole(ctx, ["FOUNDER", "EDITOR"])) throw new DomainError("Tài khoản chỉ xem không thực hiện thao tác này.");
  return ctx;
}
const provider = (p: string) => {
  if (!PROVIDERS.includes(p as ExecutableProvider)) throw new DomainError("Chọn nhà cung cấp AI hợp lệ.");
  return p as ExecutableProvider;
};

/** Approved memory for the brief (no AI, no cost). */
export async function memorySuggestionsAction(q: { productLine: string; theme: string; themeKey?: string | null; style?: string | null; secondaryStyles?: string[]; tags?: string[]; crossTheme?: boolean }): Promise<R<{ positives: MemorySuggestion[]; negatives: MemorySuggestion[] }>> {
  try {
    const { supabase } = await requireMember();
    return { ok: true, data: await memorySuggestions(supabase, q) };
  } catch (e) {
    return fail(e);
  }
}

export async function autoBriefEstimateAction(input: AutoBriefInput, p: string) {
  try {
    const { supabase } = await writer();
    const e = await estimateAutoBrief(supabase, input, provider(p));
    const { data: month } = await supabase.rpc("ai_usage_month");
    const { data: budget } = await supabase.from("ApplicationSetting").select("value").eq("key", "monthlyAiBudgetVnd").maybeSingle();
    const total = Number(budget?.value ?? 2_000_000) || 2_000_000;
    const spent = Number((month as { spentVnd?: number } | null)?.spentVnd ?? 0);
    return { ok: true as const, data: { ...e, remainingBudgetVnd: Math.max(0, total - spent) } };
  } catch (e) {
    return fail(e);
  }
}

/** ONE optional structured request; result = editable proposals (nothing saved into the project yet). */
export async function autoBriefRunAction(args: { input: AutoBriefInput; provider: string; requestKey: string; confirmPaid: boolean }): Promise<R<{ id: string; result: AutoBrief; cached: boolean; provider: string; model: string | null }>> {
  try {
    const { supabase } = await writer();
    if (!args.requestKey || args.requestKey.length < 8) throw new DomainError("Thiếu mã yêu cầu.");
    const r = await runAutoBrief(supabase, { input: args.input, providerId: provider(args.provider), requestKey: args.requestKey, confirmPaid: args.confirmPaid });
    return { ok: true, data: r, message: r.cached ? "Dùng lại đề xuất đã có cho cùng thông tin (không tính phí lại)." : undefined };
  } catch (e) {
    return fail(e);
  }
}

export async function autoBriefManualPackageAction(input: AutoBriefInput): Promise<R<string>> {
  try {
    const { supabase } = await writer();
    return { ok: true, data: await manualAutoBriefPackage(supabase, input) };
  } catch (e) {
    return fail(e);
  }
}

export async function autoBriefImportAction(args: { input: AutoBriefInput; rawJson: string; source: string }): Promise<R<{ id: string; result: AutoBrief }>> {
  try {
    const { supabase } = await writer();
    return { ok: true, data: await importAutoBrief(supabase, args) };
  } catch (e) {
    return fail(e);
  }
}

// ---- Catalog management (inside Bộ nhớ HOMIES; no new menu) ----
export async function createOptionAction(input: OptionInput): Promise<R<null>> {
  try {
    const { supabase } = await writer();
    await createOption(supabase, input);
    revalidatePath("/bo-nho/danh-muc");
    return { ok: true, data: null, message: "Đã thêm lựa chọn." };
  } catch (e) {
    return fail(e);
  }
}
export async function updateOptionAction(id: string, input: OptionInput): Promise<R<null>> {
  try {
    const { supabase } = await writer();
    await updateOption(supabase, id, input);
    revalidatePath("/bo-nho/danh-muc");
    return { ok: true, data: null, message: "Đã lưu lựa chọn." };
  } catch (e) {
    return fail(e);
  }
}
export async function setOptionStatusAction(id: string, status: "ACTIVE" | "ARCHIVED" | "REJECTED"): Promise<R<null>> {
  try {
    const { supabase } = await writer();
    await setOptionStatus(supabase, id, status);
    revalidatePath("/bo-nho/danh-muc");
    return { ok: true, data: null, message: status === "ACTIVE" ? "Đã duyệt / khôi phục." : status === "ARCHIVED" ? "Đã lưu trữ (không xoá)." : "Đã từ chối." };
  } catch (e) {
    return fail(e);
  }
}
export async function discoverOptionsAction(): Promise<R<number>> {
  try {
    const { supabase } = await writer();
    const n = await discoverOptions(supabase);
    revalidatePath("/bo-nho/danh-muc");
    return { ok: true, data: n, message: `Tìm thấy ${n} lựa chọn mới từ DNA đã xác nhận (chờ duyệt).` };
  } catch (e) {
    return fail(e);
  }
}
