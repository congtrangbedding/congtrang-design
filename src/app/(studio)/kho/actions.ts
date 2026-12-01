"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { archiveMaster, loadLibrary, setPrintStatus, updateMasterMetadata } from "@/modules/library/library";
import { checkAgainstSpec, getPrintSpecs } from "@/modules/library/print-spec";

const s = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};

async function run(code: string, fn: (c: Awaited<ReturnType<typeof requireMember>>["supabase"]) => Promise<string>): Promise<ActionState> {
  const { supabase, role } = await requireMember();
  if (role !== "FOUNDER") return { ok: false, message: "Chỉ nhà sáng lập được thực hiện thao tác này." };
  let message: string;
  try {
    message = await fn(supabase);
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath(`/kho/${code}`);
  revalidatePath("/kho");
  return { ok: true, message };
}

export async function metadataAction(code: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(code, async (c) => {
    await updateMasterMetadata(c, { id, title: s(fd, "title"), style: s(fd, "style") || null, tags: s(fd, "tags").split(",").map((t) => t.trim()).filter(Boolean) });
    return "Đã lưu (mã artwork không đổi).";
  });
}

/** Technical comparison with a supplier spec; status changes only when every check passes. */
export async function specCheckAction(code: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(code, async (c) => {
    const spec = (await getPrintSpecs(c)).find((x) => x.id === s(fd, "spec"));
    if (!spec) throw new DomainError("Hãy chọn thông số nhà in (Cài đặt → Thông số nhà in).");
    const m = (await loadLibrary(c)).find((x) => x.id === id);
    if (!m?.approval) throw new DomainError("Artwork không ở trạng thái đã phê duyệt.");
    const v = m.approval.version;
    const r = checkAgainstSpec({ width: v.width, height: v.height, bytes: v.fileSizeBytes, mime: v.mimeType }, { widthCm: Number(m.plan.widthCm), heightCm: Number(m.plan.heightCm) }, spec);
    if (!r.ok) throw new DomainError(`Chưa đạt thông số “${spec.name}”: ${r.items.filter((i) => !i.ok).map((i) => `${i.label} (${i.detail})`).join("; ")}`);
    await setPrintStatus(c, { id, status: "PRINT_SPEC_CHECKED", note: null, detail: { spec: spec.name, checks: r.items } });
    return `Đạt thông số “${spec.name}” (kiểm tra kỹ thuật, chưa phải in thực tế).`;
  });
}

export async function printStatusAction(code: string, id: string, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(code, async (c) => {
    const status = s(fd, "status");
    if (status === "PRINT_SAMPLE_APPROVED" && !fd.has("confirm")) throw new DomainError("Hãy tích xác nhận đã xem mẫu in thực tế.");
    await setPrintStatus(c, { id, status, note: s(fd, "note") || null });
    return "Đã cập nhật trạng thái in.";
  });
}

export async function archiveAction(code: string, id: string, archive: boolean, _: ActionState, fd: FormData): Promise<ActionState> {
  return run(code, async (c) => {
    await archiveMaster(c, { id, archive, reason: s(fd, "reason") });
    return archive ? "Đã lưu trữ (không xóa tệp, không dùng cho bàn giao mới)." : "Đã khôi phục.";
  });
}
