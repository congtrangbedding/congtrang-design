"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { updateImageSettings, updateStudioLimits } from "@/modules/artwork/image-settings";
import { updateAiSettings, updateRetrievalLimits } from "@/modules/creative/ai-settings";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { parseNumberField, parseVndField } from "@/modules/knowledge/schemas";
import { updateSettings } from "@/modules/settings/settings";
import { createRubricVersion, parseCriteriaLines, setRubricStatus } from "@/modules/quality/rubric";
import { updateQualitySettings } from "@/modules/quality/settings";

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

export async function saveImageSettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const int = (k: string) => {
    const v = num(fd, k);
    return v === null ? null : Math.round(v);
  };
  try {
    await updateImageSettings(supabase, {
      openai: {
        model: str(fd, "imgOpenaiModel"),
        quality: str(fd, "imgOpenaiQuality") || "high",
        outputFormat: str(fd, "imgOpenaiFormat") || "png",
        longEdgePx: int("imgOpenaiLongEdge") ?? 1536,
        maxVndPerImage: int("imgOpenaiMax"),
        textInputVndPer1M: num(fd, "imgOpenaiTextIn"),
        imageInputVndPer1M: num(fd, "imgOpenaiImageIn"),
        imageOutputVndPer1M: num(fd, "imgOpenaiImageOut"),
      },
      gemini: {
        model: str(fd, "imgGeminiModel"),
        imageSize: str(fd, "imgGeminiSize") || "2K",
        maxVndPerImage: int("imgGeminiMax"),
        inputVndPer1M: num(fd, "imgGeminiIn"),
        outputVndPer1M: num(fd, "imgGeminiOut"),
      },
      timeoutSeconds: int("imgTimeout") ?? 180,
    });
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu cấu hình tạo ảnh." };
}

export async function saveStudioLimitsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateStudioLimits(supabase, {
      imageConcurrencyLimit: num(fd, "imageConcurrencyLimit"),
      imageAttemptStaleMinutes: num(fd, "imageAttemptStaleMinutes"),
      storageQuotaMb: num(fd, "storageQuotaMb"),
    });
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu giới hạn Artwork Studio." };
}

// ---------------------------------------------------------------------------
// Phase 04: quality settings and product-line rubric versions
// ---------------------------------------------------------------------------
export async function saveQualitySettingsAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  const dec = (k: string) => (str(fd, k) === "" ? null : Number(str(fd, k).replace(",", ".")));
  try {
    await updateQualitySettings(supabase, {
      evaluationProvider: str(fd, "evaluationProvider") || "MANUAL",
      evaluationMode: str(fd, "evaluationMode") || "STANDARD",
      disagreementThreshold: num(fd, "disagreementThreshold"),
      maxRefinementCycles: num(fd, "maxRefinementCycles"),
      autoRefinementEnabled: fd.has("autoRefinementEnabled"),
      autoLoopCostCeilingVnd: num(fd, "autoLoopCostCeilingVnd"),
      minImprovementPoints: num(fd, "minImprovementPoints"),
      maxCostPerProjectVnd: num(fd, "maxCostPerProjectVnd"),
      goldenSuggestion: { aesthetic: num(fd, "goldenAesthetic"), commercial: num(fd, "goldenCommercial"), minConfidence: str(fd, "goldenConfidence") || "HIGH" },
      thumbnailSizes: str(fd, "thumbnailSizes").split(/[,\s]+/).filter(Boolean).map(Number),
      minAlignmentSamples: num(fd, "minAlignmentSamples"),
      qc: { requireSignature: fd.has("requireSignature"), minShortSidePx: num(fd, "minShortSidePx"), ratioTolerancePct: dec("ratioTolerancePct"), maxFileMb: dec("maxFileMb"), minDpi: num(fd, "minDpi") },
    });
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/cai-dat");
  return { ok: true, message: "Đã lưu cấu hình kiểm duyệt." };
}

export async function createRubricAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await createRubricVersion(supabase, { productLineCode: str(fd, "productLineCode"), version: str(fd, "version"), criteria: parseCriteriaLines(str(fd, "criteria")), notes: str(fd, "notes") || null });
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/cai-dat");
  return { ok: true, message: "Đã tạo phiên bản rubric DRAFT (chờ nhà sáng lập duyệt)." };
}

export async function rubricStatusAction(rubricId: string, status: "ACTIVE" | "RETIRED"): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await setRubricStatus(supabase, rubricId, status);
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/cai-dat");
  return { ok: true, message: status === "ACTIVE" ? "Đã duyệt rubric (phiên bản cũ được lưu lịch sử)." : "Đã ngừng dùng rubric." };
}
