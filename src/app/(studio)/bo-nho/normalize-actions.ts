"use server";

import { revalidatePath } from "next/cache";
import { hasRole, requireMember } from "@/lib/auth";
import { InvalidAiOutputError } from "@/modules/creative/validate";
import { DomainError } from "@/modules/knowledge/errors";
import { estimateDetection, runRegionDetection, type RegionDetection } from "@/modules/normalize/detect";
import { confirmAndProcess, confirmRegion, processNormalization, setDisplayedNormalization } from "@/modules/normalize/normalize";
import type { VisionProviderId } from "@/modules/quality/providers";

export type NormalizeResult<T> = { ok: true; data: T; message?: string } | { ok: false; message: string };
const PROVIDERS: VisionProviderId[] = ["OPENAI", "GEMINI", "MOCK"];

function fail(e: unknown): { ok: false; message: string } {
  if (e instanceof DomainError || e instanceof InvalidAiOutputError) return { ok: false, message: e.message };
  console.error("[normalize] unexpected error", e instanceof Error ? e.message : e);
  return { ok: false, message: "Lỗi không mong muốn khi xử lý ảnh. Ảnh gốc không bị thay đổi." };
}

async function writer() {
  const ctx = await requireMember();
  if (!hasRole(ctx, ["FOUNDER", "EDITOR"])) throw new DomainError("Tài khoản chỉ xem không chuẩn hóa ảnh.");
  return ctx;
}

const refresh = (referenceId: string) => {
  revalidatePath(`/bo-nho/${referenceId}`);
  revalidatePath("/bo-nho");
};

/** Saves the confirmed region and renders it now (one image, one request, within hosting limits). */
export async function confirmAndProcessRegionAction(args: { referenceId: string; region: unknown; detectionId: string | null; confirmed: boolean }): Promise<NormalizeResult<{ id: string }>> {
  try {
    const { supabase } = await writer();
    if (!args.confirmed) throw new DomainError("Hãy tích xác nhận đã kiểm tra vùng chọn.");
    const row = await confirmAndProcess(supabase, args);
    refresh(args.referenceId);
    return { ok: true, data: { id: row.id }, message: "Đã lưu vùng chọn và tạo artwork chuẩn hóa. Ảnh gốc được giữ nguyên." };
  } catch (e) {
    return fail(e);
  }
}

/** Saves the confirmed region only (processed later, e.g. in the batch page). */
export async function confirmRegionAction(args: { referenceId: string; region: unknown; detectionId: string | null; confirmed: boolean }): Promise<NormalizeResult<{ id: string }>> {
  try {
    const { supabase } = await writer();
    if (!args.confirmed) throw new DomainError("Hãy tích xác nhận đã kiểm tra vùng chọn.");
    const row = await confirmRegion(supabase, args);
    refresh(args.referenceId);
    return { ok: true, data: { id: row.id }, message: "Đã lưu vùng chọn (chưa xử lý)." };
  } catch (e) {
    return fail(e);
  }
}

export async function processNormalizationAction(normalizationId: string): Promise<NormalizeResult<{ referenceId: string }>> {
  try {
    const { supabase } = await writer();
    const row = await processNormalization(supabase, normalizationId);
    refresh(row.referenceArtworkId);
    return { ok: true, data: { referenceId: row.referenceArtworkId } };
  } catch (e) {
    return fail(e);
  }
}

export async function setDisplayedNormalizationAction(referenceId: string, normalizationId: string | null): Promise<NormalizeResult<null>> {
  try {
    const { supabase } = await writer();
    await setDisplayedNormalization(supabase, referenceId, normalizationId);
    refresh(referenceId);
    return { ok: true, data: null };
  } catch (e) {
    return fail(e);
  }
}

export async function estimateRegionDetectionAction(provider: string): Promise<NormalizeResult<{ isPaid: boolean; costVnd: number | null; ready: boolean; note: string | null }>> {
  try {
    const { supabase } = await writer();
    if (!PROVIDERS.includes(provider as VisionProviderId)) throw new DomainError("Chọn nhà cung cấp AI hợp lệ.");
    const e = await estimateDetection(supabase, provider as VisionProviderId);
    return { ok: true, data: { isPaid: e.isPaid, costVnd: e.costVnd, ready: e.ready, note: e.note } };
  } catch (e) {
    return fail(e);
  }
}

export async function detectRegionAction(args: { referenceId: string; provider: string; requestKey: string; confirmPaid: boolean; force: boolean }): Promise<NormalizeResult<{ id: string; provider: string; model: string | null; cached: boolean; result: RegionDetection | null; incompleteReason: string | null }>> {
  try {
    const { supabase } = await writer();
    if (!PROVIDERS.includes(args.provider as VisionProviderId)) throw new DomainError("Chọn nhà cung cấp AI hợp lệ.");
    const r = await runRegionDetection(supabase, { referenceId: args.referenceId, providerId: args.provider as VisionProviderId, requestKey: args.requestKey, confirmPaid: args.confirmPaid, force: args.force });
    const d = r.detection;
    return {
      ok: true,
      data: { id: d.id, provider: d.provider, model: d.model, cached: r.cached, result: d.status === "COMPLETED" ? (d.result as unknown as RegionDetection) : null, incompleteReason: d.incompleteReason },
      message: r.cached ? "Dùng lại đề xuất đã có cho cùng ảnh và cấu hình (không tính phí lại)." : undefined,
    };
  } catch (e) {
    return fail(e);
  }
}
