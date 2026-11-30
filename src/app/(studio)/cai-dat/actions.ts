"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { updateAiSettings, updateRetrievalLimits } from "@/modules/creative/ai-settings";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { parseNumberField, parseVndField } from "@/modules/knowledge/schemas";
import { updateSettings } from "@/modules/settings/settings";

export async function saveSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateSettings(supabase, {
      monthlyAiBudgetVnd: parseVndField(formData.get("monthlyAiBudgetVnd")),
      qualityTargetScore: parseNumberField(formData.get("qualityTargetScore")),
      maxImageOperationsPerProject: parseNumberField(formData.get("maxImageOperationsPerProject")),
    });
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu cài đặt." };
}

// ---------------------------------------------------------------------------
// Phase 02: AI provider configuration, retrieval limits, product-line profiles
// ---------------------------------------------------------------------------
const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const num = (fd: FormData, k: string): number | null => {
  const v = str(fd, k).replace(/[.\s]/g, "").replace(",", ".");
  return v === "" ? null : Number(v);
};

export async function saveAiSettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateAiSettings(supabase, {
      openai: { model: str(fd, "openaiModel"), inputVndPer1M: num(fd, "openaiInput"), outputVndPer1M: num(fd, "openaiOutput") },
      gemini: { model: str(fd, "geminiModel"), inputVndPer1M: num(fd, "geminiInput"), outputVndPer1M: num(fd, "geminiOutput") },
      maxOutputTokens: num(fd, "maxOutputTokens") ?? undefined,
      timeoutSeconds: num(fd, "timeoutSeconds") ?? undefined,
    });
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu cấu hình AI." };
}

export async function saveRetrievalLimitsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateRetrievalLimits(supabase, { golden: num(fd, "golden"), positive: num(fd, "positive"), negative: num(fd, "negative"), rules: num(fd, "rules") });
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu giới hạn truy xuất." };
}

export async function saveProductLineProfileAction(lineId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const val = (k: string) => str(fd, k).slice(0, 2000) || null;
  const { error } = await supabase
    .from("ProductLine")
    .update({
      styleCharacteristics: val("styleCharacteristics"),
      targetCustomer: val("targetCustomer"),
      commercialPositioning: val("commercialPositioning"),
      designRestrictions: val("designRestrictions"),
    })
    .eq("id", lineId);
  if (error) return { ok: false, message: "Không lưu được hồ sơ dòng sản phẩm." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu hồ sơ." };
}
