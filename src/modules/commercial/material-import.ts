/**
 * Phase 06 — Smart Template ST-A.1: Material Library content import (JSON). Pure and client-safe.
 * The JSON is treated as DRAFT content: profile texts are written as a draft (an approved profile returns to DRAFT),
 * headlines become DRAFT claims; approval stays a founder action in the app. Missing fields never erase existing
 * content, sizes / shapes / images are never touched, and an "APPROVED" flag in the file is ignored.
 */
import { z } from "zod";
import { MATERIAL_CODES, type MaterialCode } from "./constants";

export const CLAIM_SECTIONS = ["TAGLINE", "SURFACE", "EDGE", "BACKING", "FEATURES", "CLEANING"] as const;
export type ClaimSection = (typeof CLAIM_SECTIONS)[number];
export const CLAIM_SECTION_LABEL: Record<ClaimSection, string> = {
  TAGLINE: "Khẩu hiệu",
  SURFACE: "Bề mặt (M03)",
  EDGE: "Đường viền (M04)",
  BACKING: "Mặt đế (M05)",
  FEATURES: "Đặc điểm (D02)",
  CLEANING: "Vệ sinh (M06)",
};

const text = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).optional();
const block = z.object({ headline: text(500), description: text(2000) }).optional();
const materialSchema = z.object({
  code: z.enum(MATERIAL_CODES, { message: "Mã chất liệu phải là BALI, CUU hoặc SILICON." }),
  name: text(80),
  material: text(80),
  tagline: text(500),
  surface: block,
  edge: block,
  backing: block,
  features: block,
  cleaning: block,
});
export const materialLibraryJsonSchema = z.object({
  libraryName: z.string().optional(),
  version: z.string().optional(),
  approvalStatus: z.string().optional(),
  materials: z
    .array(materialSchema)
    .min(1, "Không có chất liệu nào.")
    .max(3)
    .refine((m) => new Set(m.map((x) => x.code)).size === m.length, "Mỗi chất liệu chỉ được xuất hiện một lần."),
});
export type MaterialLibraryJson = z.infer<typeof materialLibraryJsonSchema>;

export function parseMaterialLibraryJson(raw: string): { ok: true; data: MaterialLibraryJson; warnings: string[] } | { ok: false; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ["Không đọc được JSON (sai cú pháp). Hãy dán nguyên văn nội dung JSON."] };
  }
  const parsed = materialLibraryJsonSchema.safeParse(json);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.join(".") || "JSON"}: ${i.message}`) };
  const warnings: string[] = [];
  if (parsed.data.approvalStatus && parsed.data.approvalStatus !== "DRAFT") {
    warnings.push(`Trạng thái "${parsed.data.approvalStatus}" trong tệp bị bỏ qua: nội dung luôn được nhập ở trạng thái Nháp; chỉ nhà sáng lập phê duyệt trong ứng dụng.`);
  }
  return { ok: true, data: parsed.data, warnings };
}

/** Wording that states a technical / performance promise: allowed only once verified (warning, never blocked). */
const RISKY = [
  "chống trượt",
  "chống thấm",
  "không thấm",
  "thấm hút",
  "giặt máy",
  "kháng khuẩn",
  "chống cháy",
  "chống nước",
  "bảo hành",
  "độ bền",
  "bền bỉ",
  "độ dày",
  "không phai",
  "an toàn cho bé",
];

export type ProfileField = "description" | "surfaceDescription" | "edgeDescription" | "backingDescription" | "careInstructions";
export const PROFILE_FIELD_LABEL: Record<ProfileField, string> = {
  description: "Mô tả chất liệu (đặc điểm)",
  surfaceDescription: "Bề mặt",
  edgeDescription: "Đường viền / mép",
  backingDescription: "Mặt sau",
  careInstructions: "Hướng dẫn vệ sinh",
};
export type CurrentProfile = { code: string; displayName: string; approvalStatus: string } & Record<ProfileField, string | null>;
export type CurrentClaim = { materialCode: string; kind: string; section: string | null; text: string; status: string };
export type PlannedClaim = { kind: "HEADLINE"; section: ClaimSection; text: string };
export type MaterialPlan = {
  code: MaterialCode;
  displayName: string;
  fieldChanges: { field: ProfileField; label: string; from: string | null; to: string }[];
  fieldsUnchanged: number;
  claimsToAdd: PlannedClaim[];
  claimsExisting: number;
  warnings: string[];
};

/** What an import would change, material by material (nothing is written here). */
export function planMaterialImport(data: MaterialLibraryJson, profiles: CurrentProfile[], claims: CurrentClaim[]): MaterialPlan[] {
  return data.materials.map((m) => {
    const p = profiles.find((x) => x.code === m.code);
    const wanted: [ProfileField, string | undefined][] = [
      ["description", m.features?.description],
      ["surfaceDescription", m.surface?.description],
      ["edgeDescription", m.edge?.description],
      ["backingDescription", m.backing?.description],
      ["careInstructions", m.cleaning?.description],
    ];
    const fieldChanges: MaterialPlan["fieldChanges"] = [];
    let fieldsUnchanged = 0;
    for (const [field, value] of wanted) {
      if (!value) continue; // absent in the file: existing content is kept
      const from = p?.[field] ?? null;
      if (from === value) fieldsUnchanged++;
      else fieldChanges.push({ field, label: PROFILE_FIELD_LABEL[field], from, to: value });
    }
    const headlines: PlannedClaim[] = [];
    const add = (section: ClaimSection, t?: string) => t && headlines.push({ kind: "HEADLINE", section, text: t });
    add("TAGLINE", m.tagline);
    add("SURFACE", m.surface?.headline);
    add("EDGE", m.edge?.headline);
    add("BACKING", m.backing?.headline);
    add("FEATURES", m.features?.headline);
    add("CLEANING", m.cleaning?.headline);
    const live = claims.filter((c) => c.materialCode === m.code && c.status !== "ARCHIVED");
    const exists = (c: PlannedClaim) => live.some((x) => x.kind === c.kind && x.section === c.section && x.text === c.text);
    const claimsToAdd = headlines.filter((c) => !exists(c));

    const warnings: string[] = [];
    if (p?.approvalStatus === "APPROVED" && fieldChanges.length) warnings.push("Hồ sơ đang ở trạng thái Đã duyệt: nhập sẽ đưa hồ sơ về Nháp và cần duyệt lại.");
    const allText = [...fieldChanges.map((f) => f.to), ...claimsToAdd.map((c) => c.text)].join(" \n ").toLocaleLowerCase("vi");
    const risky = RISKY.filter((w) => allText.includes(w));
    if (risky.length) warnings.push(`Có từ ngữ cam kết kỹ thuật (${risky.join(", ")}): chỉ phê duyệt khi đã kiểm chứng.`);
    return { code: m.code, displayName: p?.displayName ?? m.code, fieldChanges, fieldsUnchanged, claimsToAdd, claimsExisting: headlines.length - claimsToAdd.length, warnings };
  });
}
