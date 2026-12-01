import { createHash } from "node:crypto";
import sharp from "sharp";
import { candidateStorage } from "@/lib/storage/supabase";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { parseRatio, ratioDeviation } from "@/modules/artwork/aspect";
import type { EngineDeps } from "@/modules/artwork/engine";
import { CANDIDATE_LIMITS } from "@/modules/artwork/image";
import { QC_SEVERITY, type QcStatus } from "./constants";
import { getQualitySettings, type QualitySettings } from "./settings";
import { sameText } from "./text-check";

export type QcItem = { key: string; label: string; status: QcStatus; expected: string | null; actual: string | null; detail: string };
type Version = Tables<"ArtworkVersion">;

const ALLOWED: Record<string, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };
/** Pixel-altering steps that invalidate earlier deterministic text/brand metadata. */
const PIXEL_CHANGES = new Set(["GENERATED", "MANUAL_IMPORT", "PROVIDER_EDIT", "MANUAL_REVISION", "CROP_PAD"]);

export function overallStatus(items: QcItem[]): QcStatus {
  return items.reduce<QcStatus>((w, i) => (QC_SEVERITY[i.status] > QC_SEVERITY[w] ? i.status : w), "PASS");
}

/** Root → current list of versions (parents must belong to the same candidate). */
export function versionChain(all: Version[], versionId: string): Version[] {
  const byId = new Map(all.map((v) => [v.id, v]));
  const out: Version[] = [];
  let cur = byId.get(versionId);
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    out.unshift(cur);
    cur = cur.parentVersionId ? byId.get(cur.parentVersionId) : undefined;
  }
  return out;
}

const derivation = (v: Version) => (v.derivation ?? {}) as { spec?: Record<string, unknown>; text?: string };

/**
 * METHOD A (controlled text layer): metadata of the last software-rendered text layer compared with the approved
 * exact text (NFC). Even a match needs a visual confirmation (rendering, clipping, contrast). METHOD B (AI-drawn
 * text): always requires human visual confirmation; AI recognition is only an aid.
 */
export function exactTextCheck(chain: Version[], exactText: string): { item: QcItem; method: "TEXT_LAYER" | "AI_TEXT" } {
  const label = "Chữ tiếng Việt đúng nguyên văn";
  if (!exactText.trim()) return { method: "AI_TEXT", item: { key: "exact_text", label, status: "PASS", expected: "", actual: null, detail: "Artwork này không yêu cầu chữ." } };
  const idx = chain.map((v) => v.kind).lastIndexOf("TEXT_LAYER");
  if (idx < 0) {
    return {
      method: "AI_TEXT",
      item: { key: "exact_text", label, status: "REQUIRES_HUMAN_REVIEW", expected: exactText, actual: null, detail: "Chữ do AI vẽ (chế độ A): bắt buộc kiểm tra từng dấu bằng mắt. Nhận dạng chữ bằng AI chỉ để hỗ trợ, không tuyệt đối." },
    };
  }
  const layerText = String(derivation(chain[idx]!).spec?.text ?? "");
  if (!sameText(layerText, exactText)) {
    return { method: "TEXT_LAYER", item: { key: "exact_text", label, status: "FAIL", expected: exactText, actual: layerText, detail: "Lớp chữ không khớp nguyên văn chữ đã duyệt." } };
  }
  const later = chain.slice(idx + 1).filter((v) => PIXEL_CHANGES.has(v.kind));
  return {
    method: "TEXT_LAYER",
    item: {
      key: "exact_text",
      label,
      status: "REQUIRES_HUMAN_REVIEW",
      expected: exactText,
      actual: layerText,
      detail: later.length
        ? `Metadata lớp chữ khớp, nhưng ảnh đã thay đổi sau đó (${later.map((v) => `v${v.versionNumber}`).join(", ")}): chữ có thể bị cắt hoặc vẽ lại. Bắt buộc kiểm tra bằng mắt.`
        : "Metadata lớp chữ khớp nguyên văn (NFC). Vẫn cần xác nhận bằng mắt chữ hiển thị đúng, không bị che hoặc cắt.",
    },
  };
}

/** Deterministic check of a software-rendered HOMIES signature; AI-drawn or missing signatures need a human. */
export function signatureCheck(chain: Version[], requireSignature: boolean): QcItem {
  const label = "Chữ ký HOMIES";
  if (!requireSignature) return { key: "homies_signature", label, status: "PASS", expected: null, actual: null, detail: "Không yêu cầu chữ ký (Cài đặt)." };
  const idx = chain.map((v) => v.kind).lastIndexOf("SIGNATURE");
  if (idx < 0) {
    return { key: "homies_signature", label, status: "REQUIRES_HUMAN_REVIEW", expected: "HOMIES, nhỏ, góc dưới phải", actual: null, detail: "Không có lớp chữ ký do phần mềm vẽ. Nếu AI đã vẽ chữ HOMIES, cần xác nhận bằng mắt; nếu chưa có, thêm ở bước 5." };
  }
  const d = derivation(chain[idx]!);
  const spec = (d.spec ?? {}) as { position?: string; heightPct?: number };
  const later = chain.slice(idx + 1).filter((v) => PIXEL_CHANGES.has(v.kind) || v.kind === "TEXT_LAYER");
  if (later.length) {
    return { key: "homies_signature", label, status: "REQUIRES_HUMAN_REVIEW", expected: "HOMIES", actual: String(d.text ?? ""), detail: `Ảnh đã thay đổi sau khi thêm chữ ký (${later.map((v) => `v${v.versionNumber}`).join(", ")}): chữ ký có thể bị cắt hoặc bị che.` };
  }
  const problems: string[] = [];
  if (d.text !== "HOMIES") return { key: "homies_signature", label, status: "FAIL", expected: "HOMIES", actual: String(d.text ?? ""), detail: "Chữ ký không đúng chính tả HOMIES." };
  if (spec.position !== "bottom-right") problems.push(`vị trí ${spec.position ?? "?"} (mặc định: góc dưới phải)`);
  const h = Number(spec.heightPct);
  if (!(h >= 2 && h <= 5)) problems.push(`cao ${h}% ảnh (khuyến nghị 2–5%)`);
  return {
    key: "homies_signature",
    label,
    status: problems.length ? "WARNING" : "PASS",
    expected: "HOMIES, góc dưới phải, cao 2–5%",
    actual: `HOMIES, ${spec.position}, ${h}%`,
    detail: problems.length ? `Chữ ký do phần mềm vẽ: ${problems.join("; ")}.` : "Chữ ký do phần mềm vẽ: đúng chính tả, đúng vị trí, kích thước phù hợp. Chữ ký lặp / che nội dung: kiểm tra bằng mắt.",
  };
}

type Measured = { data: Buffer | null; readError: string | null; previewOk: boolean };

/** Builds every QC item from measured values. Exported for unit tests. */
export async function buildQcItems(args: {
  version: Version;
  chain: Version[];
  candidate: Tables<"ArtworkCandidate">;
  plan: Tables<"ArtworkPlan">;
  planCount: number;
  expectedCount: number;
  currentBriefId: string | null;
  settings: QualitySettings;
  measured: Measured;
}): Promise<{ items: QcItem[]; sha256: string | null; textMethod: "TEXT_LAYER" | "AI_TEXT" }> {
  const { version: v, plan, settings, measured } = args;
  const q = settings.qc;
  const items: QcItem[] = [];
  const add = (key: string, label: string, status: QcStatus, detail: string, expected: string | null = null, actual: string | null = null) =>
    items.push({ key, label, status, expected, actual, detail });
  const text = exactTextCheck(args.chain, plan.exactText);
  let sha: string | null = null;

  if (!measured.data) {
    add("file_exists", "Tệp gốc tồn tại", "FAIL", `Không đọc được tệp gốc từ lưu trữ: ${measured.readError ?? "không rõ"}.`, v.storageKey, null);
    for (const [k, l] of [["file_integrity", "Toàn vẹn tệp (SHA-256)"], ["decode", "Giải mã ảnh"], ["mime_type", "Loại MIME thực tế"], ["format", "Định dạng"], ["file_size", "Dung lượng"], ["dimensions", "Kích thước pixel"], ["aspect_ratio", "Tỉ lệ khung"], ["orientation", "Hướng ảnh"]] as const) {
      add(k, l, "NOT_CHECKED", "Không kiểm tra được vì không đọc được tệp gốc.");
    }
  } else {
    const data = measured.data;
    add("file_exists", "Tệp gốc tồn tại", "PASS", "Đọc được tệp gốc từ bucket riêng tư.", v.storageKey, v.storageKey);
    sha = createHash("sha256").update(data).digest("hex");
    add("file_integrity", "Toàn vẹn tệp (SHA-256)", sha === v.sha256 ? "PASS" : "FAIL", sha === v.sha256 ? "Mã băm khớp với lúc lưu." : "Mã băm KHÔNG khớp: tệp đã bị thay đổi hoặc hỏng.", v.sha256, sha);
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>["metadata"]>> | null = null;
    let opaque = true;
    try {
      meta = await sharp(data, { limitInputPixels: CANDIDATE_LIMITS.maxPixels, failOn: "error" }).metadata();
      const stats = await sharp(data, { limitInputPixels: CANDIDATE_LIMITS.maxPixels, failOn: "error" }).stats();
      opaque = stats.isOpaque;
      add("decode", "Giải mã ảnh", "PASS", "Giải mã đầy đủ toàn bộ pixel.");
    } catch (e) {
      add("decode", "Giải mã ảnh", "FAIL", `Không giải mã được: ${e instanceof Error ? e.message.slice(0, 120) : "lỗi"}.`);
    }
    if (meta) {
      const fmt = meta.format ?? "";
      const mime = ALLOWED[fmt] ?? null;
      add("format", "Định dạng", mime ? "PASS" : "FAIL", mime ? fmt.toUpperCase() : `Định dạng ${fmt} không được hỗ trợ (PNG / JPEG / WebP).`, "PNG / JPEG / WebP", fmt);
      add("mime_type", "Loại MIME thực tế", mime === v.mimeType ? "PASS" : "FAIL", mime === v.mimeType ? "Khớp với metadata." : "Nội dung tệp không khớp loại MIME đã lưu.", v.mimeType, mime);
      const w = meta.autoOrient?.width ?? meta.width ?? 0;
      const h = meta.autoOrient?.height ?? meta.height ?? 0;
      const sizeOk = data.length === v.fileSizeBytes && data.length <= q.maxFileMb * 1048576;
      add("file_size", "Dung lượng", sizeOk ? "PASS" : "FAIL", `${(data.length / 1048576).toFixed(2)} MB${data.length !== v.fileSizeBytes ? " — khác dung lượng đã lưu" : ""}${data.length > q.maxFileMb * 1048576 ? ` — vượt ${q.maxFileMb} MB` : ""}`, `${v.fileSizeBytes} byte, ≤ ${q.maxFileMb} MB`, `${data.length} byte`);
      const dimsMatch = w === v.width && h === v.height;
      const shortSide = Math.min(w, h);
      add(
        "dimensions",
        "Kích thước pixel",
        !dimsMatch ? "FAIL" : shortSide < q.minShortSidePx ? "WARNING" : "PASS",
        !dimsMatch ? "Kích thước đo được khác metadata." : shortSide < q.minShortSidePx ? `Cạnh ngắn ${shortSide} px < ${q.minShortSidePx} px khuyến nghị.` : "Đúng metadata, đủ cạnh ngắn tối thiểu.",
        `${v.width}×${v.height} px, cạnh ngắn ≥ ${q.minShortSidePx}`,
        `${w}×${h} px`,
      );
      const dev = ratioDeviation(w, h, plan.aspectRatio);
      add(
        "aspect_ratio",
        "Tỉ lệ khung",
        dev * 100 <= q.ratioTolerancePct ? "PASS" : "FAIL",
        dev * 100 <= q.ratioTolerancePct ? `Lệch ${(dev * 100).toFixed(2)}% (cho phép ${q.ratioTolerancePct}%).` : `Lệch ${(dev * 100).toFixed(1)}% so với ${plan.aspectRatio}: cần cắt hoặc thêm viền (không kéo giãn, không tự sửa).`,
        `${plan.aspectRatio} (${parseRatio(plan.aspectRatio).toFixed(3)}) · ${Number(plan.widthCm)}×${Number(plan.heightCm)} cm`,
        `${(w / h).toFixed(3)}`,
      );
      const ratio = parseRatio(plan.aspectRatio);
      const landscape = w > h;
      const orientOk = ratio === 1 ? Math.abs(w - h) / Math.max(w, h) < 0.1 : ratio > 1 === landscape;
      add("orientation", "Hướng ảnh", orientOk ? "PASS" : "FAIL", orientOk ? "Đúng hướng yêu cầu." : "Sai hướng (ngang / dọc).", ratio > 1 ? "Ngang" : ratio < 1 ? "Dọc" : "Vuông", landscape ? "Ngang" : w === h ? "Vuông" : "Dọc");
      if (meta.hasAlpha) add("transparency", "Nền trong suốt", opaque ? "PASS" : "WARNING", opaque ? "Có kênh alpha nhưng không có vùng trong suốt." : "Có vùng trong suốt: cần kiểm tra khi in.");
      if (q.minDpi === null) add("print_technical", "Yêu cầu kỹ thuật nhà in", "NOT_CHECKED", "Chưa cấu hình yêu cầu DPI của nhà in (Cài đặt → Kiểm duyệt). Không suy diễn “sẵn sàng in”.");
      else {
        const dpi = Math.round(w / (Number(plan.widthCm) / 2.54));
        add("print_technical", "Yêu cầu kỹ thuật nhà in", dpi >= q.minDpi ? "PASS" : "FAIL", `≈ ${dpi} DPI ở ${Number(plan.widthCm)} cm (yêu cầu ${q.minDpi}). Đây là kiểm tra kỹ thuật, không phải kiểm tra in thực tế.`, `≥ ${q.minDpi} DPI`, `${dpi} DPI`);
      }
    }
  }

  const codeOk = args.candidate.code.startsWith(`${plan.designCode}-C`);
  add("artwork_identifier", "Mã artwork duy nhất", codeOk ? "PASS" : "FAIL", codeOk ? "Mã phương án duy nhất (ràng buộc CSDL) và thuộc đúng mã artwork." : "Mã phương án không thuộc mã artwork của kế hoạch.", `${plan.designCode}-Cxx`, args.candidate.code);
  add("expected_count", "Số lượng artwork của bộ", args.planCount === args.expectedCount ? "PASS" : "FAIL", `Brief có ${args.planCount} artwork, dự án yêu cầu ${args.expectedCount}.`, String(args.expectedCount), String(args.planCount));
  const linked = args.currentBriefId !== null && plan.briefId === args.currentBriefId;
  add("brief_linkage", "Liên kết brief đã duyệt", linked ? "PASS" : "FAIL", linked ? "Thuộc Master Design Brief hiện tại đã duyệt." : "Không thuộc brief hiện tại đã duyệt (brief đã thay đổi).");
  const parent = v.parentVersionId ? args.chain.find((x) => x.id === v.parentVersionId) : null;
  const integrityOk =
    v.storageKey.includes(v.id.toLowerCase()) &&
    v.previewKey.includes(v.id.toLowerCase()) &&
    v.candidateId === args.candidate.id &&
    (v.parentVersionId === null ? v.versionNumber === 1 : Boolean(parent && parent.candidateId === v.candidateId && parent.versionNumber < v.versionNumber));
  add("version_integrity", "Toàn vẹn phiên bản", integrityOk ? "PASS" : "FAIL", integrityOk ? `v${v.versionNumber} bất biến, khóa lưu trữ riêng, chuỗi phiên bản hợp lệ.` : "Chuỗi phiên bản hoặc khóa lưu trữ không hợp lệ.");
  add("storage", "Lưu trữ (bản xem trước)", measured.previewOk ? "PASS" : "FAIL", measured.previewOk ? "Bản xem trước WebP có trong bucket riêng tư." : "Không đọc được bản xem trước.");
  items.push(text.item);
  items.push(signatureCheck(args.chain, q.requireSignature));
  add("print_physical", "Kiểm tra in thực tế", "NOT_CHECKED", "PENDING: cần bằng chứng in thử từ nhà cung cấp (Giai đoạn 05). Không được coi là đạt.");
  return { items, sha256: sha, textMethod: text.method };
}

/** Runs deterministic QC on ONE version (real stored bytes) and saves an immutable report. */
export async function runTechnicalQc(client: HomiesClient, versionId: string, deps: EngineDeps = {}) {
  const v = assertOk(await client.from("ArtworkVersion").select("*").eq("id", versionId).maybeSingle());
  if (!v) throw new DomainError("Không tìm thấy phiên bản artwork.");
  const [candidate, plan, versions, project] = await Promise.all([
    client.from("ArtworkCandidate").select("*").eq("id", v.candidateId).single(),
    client.from("ArtworkPlan").select("*").eq("id", v.artworkPlanId).single(),
    client.from("ArtworkVersion").select("*").eq("candidateId", v.candidateId),
    client.from("DesignProject").select("artworkCount").eq("id", v.projectId).single(),
  ]);
  const p = assertOk(plan);
  const [{ count }, brief, settings] = await Promise.all([
    client.from("ArtworkPlan").select("id", { count: "exact", head: true }).eq("briefId", p.briefId),
    client.from("DesignBrief").select("id").eq("projectId", v.projectId).eq("isCurrent", true).eq("status", "APPROVED").maybeSingle(),
    getQualitySettings(client),
  ]);
  const store = (deps.candidateStorage ?? candidateStorage)(client);
  const measured: Measured = { data: null, readError: null, previewOk: false };
  try {
    measured.data = await store.get(v.storageKey);
  } catch (e) {
    measured.readError = e instanceof Error ? e.message.slice(0, 160) : "lỗi lưu trữ";
  }
  try {
    measured.previewOk = (await store.get(v.previewKey)).length > 0;
  } catch {
    measured.previewOk = false;
  }
  const built = await buildQcItems({
    version: v,
    chain: versionChain(assertOk(versions), v.id),
    candidate: assertOk(candidate),
    plan: p,
    planCount: count ?? 0,
    expectedCount: assertOk(project).artworkCount,
    currentBriefId: brief.data?.id ?? null,
    settings,
    measured,
  });
  const { data, error } = await client
    .from("ArtworkQcReport")
    .insert({
      versionId: v.id,
      projectId: v.projectId,
      artworkPlanId: v.artworkPlanId,
      sha256: built.sha256,
      status: overallStatus(built.items),
      textMethod: built.textMethod,
      checks: built.items as never,
      requirements: settings.qc as never,
    })
    .select("*")
    .single();
  if (error) throw toDomainError(error);
  return data!;
}
