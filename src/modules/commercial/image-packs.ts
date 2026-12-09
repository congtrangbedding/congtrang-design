/**
 * Phase 06 — ST-A.3: Commercial Image Packs (pure, client-safe).
 * Layer C of the Material Library: finished commercial images per material and concept, 8 fixed slots F01–F08 linked to
 * the Material Library V2.0 groups (wording referenced, not copied). Nothing here calls an AI provider.
 */
import type { MaterialCode } from "./constants";
import { SECTION_DEFS, type SectionCode } from "./material-sections";

export const PACK_THEMES = ["NEUTRAL", "CHRISTMAS", "TET", "CUSTOM"] as const;
export type PackTheme = (typeof PACK_THEMES)[number];
export const PACK_THEME_LABEL: Record<PackTheme, string> = {
  NEUTRAL: "Neutral Living Premium",
  CHRISTMAS: "Christmas Premium",
  TET: "Lunar New Year Premium",
  CUSTOM: "Concept tùy chỉnh",
};

export const PACK_SLOTS = SECTION_DEFS.map((d) => ({ code: d.code, name: d.name }));
export const PACK_SLOT_CODES = SECTION_DEFS.map((d) => d.code) as SectionCode[];

/** What a slot's image must show (semantic QC guidance for the human reviewer). */
export const SLOT_EXPECTATION: Record<SectionCode, string> = {
  F01: "Ảnh macro bề mặt chất liệu.",
  F02: "Bối cảnh lau chân phù hợp hoặc thử nghiệm thấm hút thật.",
  F03: "Lật góc thảm, thấy rõ mặt đế.",
  F04: "Cận cảnh đường viền hoặc mép thảm.",
  F05: "Góc thấp, ngang sát sàn, thể hiện kết cấu / độ dày đúng thực tế.",
  F06: "Góc nhìn từ trên xuống, thể hiện kích thước.",
  F07: "Lifestyle minh họa công dụng.",
  F08: "Thao tác vệ sinh phù hợp với hướng dẫn đã duyệt.",
};

/** HOMIES image standard. */
export const IMAGE_STANDARD = { width: 800, height: 800, format: "image/png", logoSafeZonePx: 80, maxBytes: 5 * 1024 * 1024 } as const;

export const MANUAL_QC_ITEMS = [
  { key: "materialAccurate", label: "Đúng chất liệu" },
  { key: "artworkAccurate", label: "Đúng họa tiết / artwork" },
  { key: "textAccurate", label: "Chữ trên ảnh chính xác" },
  { key: "cameraAngle", label: "Đúng góc chụp của vị trí" },
  { key: "thicknessAccurate", label: "Không phóng đại độ dày" },
  { key: "logoSafeZone", label: "Chừa vùng logo 10% phía trên (80 px)" },
  { key: "seamlessBackground", label: "Nền liền mạch, không đường phân cách" },
  { key: "claimsMatchVerified", label: "Công năng khớp dữ liệu đã xác minh" },
] as const;
export type ManualQcKey = (typeof MANUAL_QC_ITEMS)[number]["key"];
export type ManualQc = Partial<Record<ManualQcKey, boolean>> & { note?: string };
export const manualQcComplete = (q: ManualQc | null | undefined) => MANUAL_QC_ITEMS.every((i) => q?.[i.key] === true);

// ---------------------------------------------------------------------------
// Smart bulk upload: slot detection from the file name (never from the order of the files)
// ---------------------------------------------------------------------------
const PREFIX_MATERIAL: Record<string, MaterialCode | null> = { F: null, B: "BALI", C: "CUU", S: "SILICON" };

export type FilenameDetection = { slot: SectionCode | null; prefix: string | null; prefixMaterial: MaterialCode | null; materialMismatch: boolean };

/** "S01-surface.png" → F01 · "B03_backing.png" → F03 · "f8.png" → F08 · "IMG_1234.png" → null. */
export function detectSlotFromFilename(filename: string, packMaterial: MaterialCode): FilenameDetection {
  const base = filename.split(/[\\/]/).pop() ?? filename;
  const m = base.match(/^([FBCS])0?([1-8])(?![0-9])/i);
  if (!m) return { slot: null, prefix: null, prefixMaterial: null, materialMismatch: false };
  const prefix = m[1]!.toUpperCase();
  const prefixMaterial = PREFIX_MATERIAL[prefix] ?? null;
  return { slot: `F0${m[2]}` as SectionCode, prefix, prefixMaterial, materialMismatch: prefixMaterial !== null && prefixMaterial !== packMaterial };
}

export type PlannedUpload = { index: number; filename: string; slot: SectionCode | null; warnings: string[]; needsConfirmation: boolean };

/**
 * Plans a bulk upload: detected slots, unknown names (left unassigned for manual assignment), duplicate slot codes in
 * the batch, wrong material prefix, and slots that already hold an image (replacement). Max 8 files per batch.
 */
export function planBulkUpload(files: { filename: string; slot?: SectionCode | null }[], packMaterial: MaterialCode, filledSlots: SectionCode[]) {
  const errors: string[] = [];
  if (files.length > 8) errors.push(`Tối đa 8 ảnh mỗi lần nạp (đang chọn ${files.length}).`);
  const planned: PlannedUpload[] = files.map((f, index) => {
    const d = detectSlotFromFilename(f.filename, packMaterial);
    const slot = f.slot === undefined ? d.slot : f.slot;
    const warnings: string[] = [];
    if (slot === null) warnings.push("Không nhận diện được mã từ tên file — hãy chọn vị trí.");
    if (d.materialMismatch) warnings.push(`Tiền tố “${d.prefix}” là của ${d.prefixMaterial}, khác chất liệu của bộ ảnh.`);
    return { index, filename: f.filename, slot, warnings, needsConfirmation: d.materialMismatch };
  });
  for (const p of planned) {
    if (!p.slot) continue;
    if (planned.filter((x) => x.slot === p.slot).length > 1) {
      p.warnings.push(`Trùng vị trí ${p.slot} với ảnh khác trong lần nạp này.`);
      p.needsConfirmation = true;
    }
    if (filledSlots.includes(p.slot)) {
      p.warnings.push(`${p.slot} đã có ảnh: ảnh mới sẽ thay thế (ảnh cũ vẫn được lưu).`);
      p.needsConfirmation = true;
    }
  }
  const duplicateSlots = PACK_SLOT_CODES.filter((c) => planned.filter((p) => p.slot === c).length > 1);
  return { planned, errors, duplicateSlots, unassigned: planned.filter((p) => !p.slot).length };
}

// ---------------------------------------------------------------------------
// Automatic QC (measurable facts only — never visual judgement)
// ---------------------------------------------------------------------------
export type AutoQcCheck = { key: string; label: string; status: "PASS" | "WARN" | "FAIL"; detail: string };

export function automaticQc(meta: { mimeType: string; width: number; height: number; fileSizeBytes: number; filename: string; duplicateOf?: string | null }, slot: SectionCode | null): AutoQcCheck[] {
  const checks: AutoQcCheck[] = [];
  checks.push(
    meta.mimeType === "image/png"
      ? { key: "format", label: "Định dạng", status: "PASS", detail: "PNG" }
      : { key: "format", label: "Định dạng", status: "WARN", detail: `${meta.mimeType.replace("image/", "").toUpperCase()} — chuẩn HOMIES là PNG` },
  );
  if (meta.width === IMAGE_STANDARD.width && meta.height === IMAGE_STANDARD.height) checks.push({ key: "dimensions", label: "Kích thước", status: "PASS", detail: "800 × 800 px" });
  else if (meta.width === meta.height) {
    checks.push({ key: "dimensions", label: "Kích thước", status: "WARN", detail: `${meta.width} × ${meta.height} px — đã tạo bản chuẩn 800 × 800 riêng, giữ nguyên ảnh gốc` });
  } else {
    checks.push({ key: "dimensions", label: "Kích thước", status: "FAIL", detail: `${meta.width} × ${meta.height} px — không vuông; không tự cắt / kéo giãn. Cần ảnh 1:1.` });
  }
  checks.push(
    meta.fileSizeBytes <= IMAGE_STANDARD.maxBytes
      ? { key: "fileSize", label: "Dung lượng", status: "PASS", detail: `${(meta.fileSizeBytes / 1024).toFixed(0)} KB` }
      : { key: "fileSize", label: "Dung lượng", status: "WARN", detail: `${(meta.fileSizeBytes / 1048576).toFixed(1)} MB — lớn hơn 5 MB` },
  );
  checks.push(
    meta.duplicateOf
      ? { key: "duplicate", label: "Ảnh trùng", status: "WARN", detail: `Trùng nội dung với ảnh đã có ở ${meta.duplicateOf}` }
      : { key: "duplicate", label: "Ảnh trùng", status: "PASS", detail: "Không trùng" },
  );
  if (slot) {
    const d = detectSlotFromFilename(meta.filename, "BALI");
    checks.push(
      d.slot === slot
        ? { key: "slotCode", label: "Mã đầu mục", status: "PASS", detail: `Tên file khớp ${slot}` }
        : { key: "slotCode", label: "Mã đầu mục", status: "WARN", detail: d.slot ? `Tên file ghi ${d.slot}, đặt vào ${slot}` : `Tên file không có mã; đặt thủ công vào ${slot}` },
    );
  }
  return checks;
}

// ---------------------------------------------------------------------------
// Statuses (kept separate): wording · image · technical · pack approval · publishable
// ---------------------------------------------------------------------------
export type SlotStatusInput = {
  slotCode: string;
  image: { approvalStatus: string; manualQc: ManualQc; autoQc: AutoQcCheck[] } | null;
  copyApproval: string; // NONE (library wording) | DRAFT | APPROVED
  section: { headline: string | null; shortDescription: string | null; contentApproval: string; technicalVerification: string } | null;
};
export type SlotStatus = {
  image: "MISSING" | "PENDING" | "APPROVED" | "REJECTED";
  manualQc: "NOT_DONE" | "COMPLETE";
  autoQc: "PASS" | "WARN" | "FAIL" | "NONE";
  wording: "LIBRARY_APPROVED" | "LIBRARY_DRAFT" | "OWN_DRAFT" | "OWN_APPROVED";
  technical: "PENDING" | "VERIFIED" | "REJECTED";
  readyForPack: boolean;
  publishable: boolean;
  blockers: string[];
};

export function slotStatus(s: SlotStatusInput): SlotStatus {
  const image = !s.image ? "MISSING" : s.image.approvalStatus === "APPROVED" ? "APPROVED" : s.image.approvalStatus === "REJECTED" ? "REJECTED" : "PENDING";
  const auto = !s.image ? "NONE" : s.image.autoQc.some((c) => c.status === "FAIL") ? "FAIL" : s.image.autoQc.some((c) => c.status === "WARN") ? "WARN" : "PASS";
  const wording =
    s.copyApproval === "APPROVED" ? "OWN_APPROVED" : s.copyApproval === "DRAFT" ? "OWN_DRAFT" : s.section?.contentApproval === "APPROVED" && s.section.headline ? "LIBRARY_APPROVED" : "LIBRARY_DRAFT";
  const technical = s.section?.technicalVerification === "VERIFIED" ? "VERIFIED" : s.section?.technicalVerification === "REJECTED" ? "REJECTED" : "PENDING";
  const blockers: string[] = [];
  if (image === "MISSING") blockers.push("Chưa có ảnh");
  else if (image !== "APPROVED") blockers.push(image === "REJECTED" ? "Ảnh bị từ chối" : "Ảnh chưa duyệt");
  if (auto === "FAIL") blockers.push("QC tự động không đạt");
  if (wording === "OWN_DRAFT") blockers.push("Câu chữ riêng chưa duyệt");
  if (wording === "LIBRARY_DRAFT") blockers.push("Câu chữ thư viện chưa duyệt");
  const readyForPack = image === "APPROVED" && (wording === "OWN_APPROVED" || s.copyApproval === "NONE");
  const publishBlockers = [...blockers];
  if (technical === "PENDING") publishBlockers.push("Công năng chưa xác minh");
  if (technical === "REJECTED") publishBlockers.push("Công năng không đạt xác minh");
  return {
    image,
    manualQc: manualQcComplete(s.image?.manualQc) ? "COMPLETE" : "NOT_DONE",
    autoQc: auto,
    wording,
    technical,
    readyForPack,
    publishable: publishBlockers.length === 0,
    blockers: publishBlockers,
  };
}

export type PackStatus = { filled: number; approvedImages: number; readyForPack: number; publishable: number; canApprove: boolean; isPublishable: boolean };
export function packStatus(versionStatus: string, slots: SlotStatusInput[]): PackStatus {
  const st = slots.map(slotStatus);
  const readyForPack = st.filter((x) => x.readyForPack).length;
  const publishable = st.filter((x) => x.publishable).length;
  return {
    filled: st.filter((x) => x.image !== "MISSING").length,
    approvedImages: st.filter((x) => x.image === "APPROVED").length,
    readyForPack,
    publishable,
    canApprove: versionStatus === "DRAFT" && slots.length === 8 && readyForPack === 8,
    // Official use: approved pack AND every slot's technical claims verified.
    isPublishable: versionStatus === "APPROVED" && slots.length === 8 && publishable === 8,
  };
}

// ---------------------------------------------------------------------------
// Smart Image Pack Resolver
// ---------------------------------------------------------------------------
export type ResolverPack = {
  id: string;
  name: string;
  materialCode: string;
  themeCode: string;
  customTheme?: string | null;
  isDefault: boolean;
  status: string;
  compatibility: { shapes?: string[] } | null;
  approvedVersion: { id: string; versionNumber: number } | null;
  /** ST-B: the editable draft version (preview / project preparation only; never publishable). */
  draftVersion?: { id: string; versionNumber: number; filled: number } | null;
};
export type ResolverResult =
  | { kind: "SUGGESTED"; rank: 1 | 2 | 3; pack: ResolverPack; reason: string }
  | { kind: "MANUAL"; candidates: ResolverPack[]; reason: string }
  | { kind: "MISSING"; reason: string };

/**
 * Picks the pack to suggest for a product: 1) approved pack of the same material and theme, 2) compatible default
 * pack, 3) approved NEUTRAL pack, 4) manual choice among compatible approved packs, 5) missing. Never another material;
 * never an archived / unapproved pack; never a pack restricted to other product shapes. The user confirms.
 */
export function resolveImagePack(packs: ResolverPack[], q: { materialCode: string; themeCode: string; customTheme?: string | null; productShape?: string | null }): ResolverResult {
  const norm = (v: string | null | undefined) => (v ?? "").trim().toLocaleLowerCase("vi");
  const compatible = (p: ResolverPack) => {
    const shapes = p.compatibility?.shapes ?? [];
    return !q.productShape || shapes.length === 0 || shapes.includes(q.productShape);
  };
  const usable = packs.filter((p) => p.materialCode === q.materialCode && p.status === "ACTIVE" && p.approvedVersion && compatible(p));
  const sameTheme = usable
    .filter((p) => p.themeCode === q.themeCode && (q.themeCode !== "CUSTOM" || (norm(p.customTheme) !== "" && norm(p.customTheme) === norm(q.customTheme))))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
  if (sameTheme.length) return { kind: "SUGGESTED", rank: 1, pack: sameTheme[0]!, reason: "Bộ đã duyệt đúng chất liệu và chủ đề." };
  const def = usable.find((p) => p.isDefault);
  if (def) return { kind: "SUGGESTED", rank: 2, pack: def, reason: "Bộ mặc định đã duyệt của chất liệu (chưa có bộ đúng chủ đề)." };
  const neutral = usable.find((p) => p.themeCode === "NEUTRAL");
  if (neutral) return { kind: "SUGGESTED", rank: 3, pack: neutral, reason: "Bộ Neutral đã duyệt (chưa có bộ đúng chủ đề hoặc bộ mặc định)." };
  if (usable.length) return { kind: "MANUAL", candidates: usable, reason: "Không có bộ phù hợp ưu tiên; hãy chọn thủ công trong các bộ đã duyệt." };
  const anyOfMaterial = packs.filter((p) => p.materialCode === q.materialCode && p.status === "ACTIVE");
  return {
    kind: "MISSING",
    reason: anyOfMaterial.length ? "Chất liệu có bộ ảnh nhưng chưa có phiên bản đã duyệt / tương thích." : "Chất liệu chưa có bộ ảnh thương mại nào.",
  };
}

export type PackCompatibility = "MATCH" | "UNRESTRICTED" | "INCOMPATIBLE";
export const PACK_COMPATIBILITY_LABEL: Record<PackCompatibility, string> = {
  MATCH: "Tương thích hình dạng",
  UNRESTRICTED: "Không giới hạn hình dạng",
  INCOMPATIBLE: "Không hợp hình dạng sản phẩm",
};
/** Compatibility of a pack with a product shape (unknown shape = not checked = UNRESTRICTED). */
export function packCompatibility(p: Pick<ResolverPack, "compatibility">, productShape: string | null | undefined): PackCompatibility {
  const shapes = p.compatibility?.shapes ?? [];
  if (!shapes.length || !productShape) return "UNRESTRICTED";
  return shapes.includes(productShape) ? "MATCH" : "INCOMPATIBLE";
}

export type PackCandidate = {
  packId: string;
  packName: string;
  versionId: string;
  versionNumber: number;
  usage: "PRODUCTION" | "PREVIEW";
  compatibility: Exclude<PackCompatibility, "INCOMPATIBLE">;
  themeMatch: boolean;
  filled?: number;
};
/**
 * ST-B: every pack version a project may pick for one material, best first (same concept, then default, then
 * NEUTRAL). Approved versions = PRODUCTION; drafts = PREVIEW only (never publishable). Never another material, never
 * an archived pack, never a shape-incompatible pack.
 */
export function packCandidates(packs: ResolverPack[], q: { materialCode: string; themeCode: string; customTheme?: string | null; productShape?: string | null }): PackCandidate[] {
  const norm = (v: string | null | undefined) => (v ?? "").trim().toLocaleLowerCase("vi");
  const themeMatch = (p: ResolverPack) => p.themeCode === q.themeCode && (q.themeCode !== "CUSTOM" || (norm(p.customTheme) !== "" && norm(p.customTheme) === norm(q.customTheme)));
  const score = (p: ResolverPack) => (themeMatch(p) ? 4 : 0) + (p.isDefault ? 2 : 0) + (p.themeCode === "NEUTRAL" ? 1 : 0);
  const out: (PackCandidate & { s: number })[] = [];
  for (const p of packs) {
    if (p.materialCode !== q.materialCode || p.status !== "ACTIVE") continue;
    const compat = packCompatibility(p, q.productShape);
    if (compat === "INCOMPATIBLE") continue;
    const base = { packId: p.id, packName: p.name, compatibility: compat, themeMatch: themeMatch(p), s: score(p) };
    if (p.approvedVersion) out.push({ ...base, versionId: p.approvedVersion.id, versionNumber: p.approvedVersion.versionNumber, usage: "PRODUCTION" });
    if (p.draftVersion) out.push({ ...base, versionId: p.draftVersion.id, versionNumber: p.draftVersion.versionNumber, usage: "PREVIEW", filled: p.draftVersion.filled, s: base.s - 10 });
  }
  return out.sort((a, b) => b.s - a.s).map(({ s: _s, ...c }) => c);
}

/** Theme of a commercial project's free-text theme (for the resolver). */
export function themeCodeOf(theme: string | null | undefined): PackTheme {
  const t = (theme ?? "").toLocaleLowerCase("vi");
  if (/giáng sinh|noel|christmas/.test(t)) return "CHRISTMAS";
  if (/tết|tet|lunar|năm mới/.test(t)) return "TET";
  if (!t) return "NEUTRAL";
  return "CUSTOM";
}
