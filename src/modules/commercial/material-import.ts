/**
 * Phase 06 — Material Library JSON import, V1.0 and V2.0 (pure, client-safe).
 *
 * Both file formats are converted by an adapter into one canonical model (3 materials × 8 groups F01–F08), then a
 * planner compares it with the database and lists every change. Nothing is written here.
 *   - null / empty in a file = unknown: never written, never turns into false / 0, never erases existing content.
 *   - Modes: FILL_MISSING (default; only empty fields; approved groups untouched) · UPDATE_SELECTED (chosen groups) ·
 *     REPLACE_MATERIAL (all groups of chosen materials, explicit confirmation).
 *   - The founder's content approval in a V2.0 file is recorded only when a FOUNDER imports and explicitly confirms
 *     it, and only for groups whose stored wording is then exactly the file's wording. Technical verification is never
 *     derived from content approval: it stays PENDING (and any wording change resets it).
 *   - Images, verified sizes, profile names and previously VERIFIED specifications are never touched.
 */
import { z } from "zod";
import { MATERIAL_CODES, type MaterialCode } from "./constants";
import { CONTENT_FIELDS, CONTENT_FIELD_LABEL, SECTION_DEFS, sectionDef, type ContentField, type SectionCode } from "./material-sections";

// Legacy (ST-A / V1.0) claim sections — still used for the V1.0 tagline and existing claims.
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

// ---------------------------------------------------------------------------
// File schemas
// ---------------------------------------------------------------------------
const t = (max: number) => z.string().trim().max(max, `Tối đa ${max} ký tự.`).nullish();
const v1Block = z.object({ headline: t(200), description: t(1000) }).nullish();
const v1Material = z.object({
  code: z.enum(MATERIAL_CODES, { message: "Mã chất liệu phải là BALI, CUU hoặc SILICON." }),
  name: t(80),
  material: t(80),
  tagline: t(500),
  surface: v1Block,
  edge: v1Block,
  backing: v1Block,
  features: v1Block,
  cleaning: v1Block,
});
const v2Section = z.object({
  code: z.enum(SECTION_DEFS.map((d) => d.code) as [SectionCode, ...SectionCode[]], { message: "Mã nhóm phải từ F01 đến F08." }),
  legacyDisplayCode: z.string().trim().regex(/^[A-Z]{1,3}[0-9]{1,3}$/, "Mã hiển thị cũ không hợp lệ.").nullish(),
  section: z.string(),
  name: t(120),
  headline: t(200),
  emphasis: t(200),
  shortDescription: t(1000),
  detailedDescription: t(2000),
  requiredImage: t(500),
  patternSync: z.enum(["ALLOWED", "CONDITIONAL", "DISABLED"]).nullish(),
  contentApproval: z.enum(["APPROVED", "DRAFT", "PENDING"]).nullish(),
  technicalVerification: z.string().nullish(),
  verificationRequired: z.array(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,59}$/)).max(20).nullish(),
  productionStatus: z.string().nullish(),
});
const specValue = z.union([z.string().max(500), z.number(), z.boolean(), z.array(z.unknown()).max(40), z.record(z.string(), z.unknown())]).nullable();
const v2Material = z.object({
  code: z.enum(MATERIAL_CODES, { message: "Mã chất liệu phải là BALI, CUU hoặc SILICON." }),
  name: t(80),
  material: t(80),
  technicalSpecifications: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,59}$/), specValue).nullish(),
  verifiedFeatures: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,59}$/), specValue).nullish(),
  sections: z.array(v2Section).max(8),
});
const uniqueCodes = (m: { code: string }[]) => new Set(m.map((x) => x.code)).size === m.length;
const v1File = z.object({
  libraryName: z.string().nullish(),
  version: z.string().nullish(),
  approvalStatus: z.string().nullish(),
  materials: z.array(v1Material).min(1, "Không có chất liệu nào.").max(3).refine(uniqueCodes, "Mỗi chất liệu chỉ được xuất hiện một lần."),
});
const v2File = z.object({
  libraryName: z.string().nullish(),
  version: z.string(),
  format: z.string().nullish(),
  approvedDate: z.string().nullish(),
  contentApproval: z.string().nullish(),
  productionStatus: z.string().nullish(),
  importPolicy: z.record(z.string(), z.unknown()).nullish(),
  materials: z.array(v2Material).min(1, "Không có chất liệu nào.").max(3).refine(uniqueCodes, "Mỗi chất liệu chỉ được xuất hiện một lần."),
});

// ---------------------------------------------------------------------------
// Canonical model
// ---------------------------------------------------------------------------
export type CanonicalSection = { code: SectionCode; fileApproved: boolean; fields: Partial<Record<ContentField, string | string[]>> };
export type CanonicalSpec = { kind: "SPEC" | "FEATURE"; key: string; value: unknown };
export type CanonicalMaterial = { code: MaterialCode; tagline: string | null; sections: CanonicalSection[]; specs: CanonicalSpec[]; unknownSpecs: number };
export type CanonicalLibrary = { format: "V1.0" | "V2.0"; label: string; approvalRef: string | null; fileContentApproved: boolean; materials: CanonicalMaterial[] };

const clean = (v: string | null | undefined) => (v && v.trim() ? v.trim() : undefined);

function fromV1(f: z.infer<typeof v1File>): CanonicalLibrary {
  const map: [keyof z.infer<typeof v1Material>, SectionCode][] = [
    ["surface", "F01"],
    ["backing", "F03"],
    ["edge", "F04"],
    ["features", "F07"],
    ["cleaning", "F08"],
  ];
  return {
    format: "V1.0",
    label: `${f.libraryName ?? "Material Library"} ${f.version ?? "1.0"}`,
    approvalRef: null,
    fileContentApproved: false, // V1.0 has no founder content approval
    materials: f.materials.map((m) => ({
      code: m.code,
      tagline: clean(m.tagline) ?? null,
      specs: [],
      unknownSpecs: 0,
      sections: map
        .map(([k, code]) => {
          const b = m[k] as { headline?: string | null; description?: string | null } | null | undefined;
          const fields: CanonicalSection["fields"] = {};
          if (clean(b?.headline)) fields.headline = clean(b?.headline);
          if (clean(b?.description)) fields.shortDescription = clean(b?.description);
          return { code, fileApproved: false, fields };
        })
        .filter((s) => Object.keys(s.fields).length > 0),
    })),
  };
}

function fromV2(f: z.infer<typeof v2File>, errors: string[]): CanonicalLibrary {
  const approved = f.contentApproval === "APPROVED";
  return {
    format: "V2.0",
    label: `${f.libraryName ?? "Material Library"} ${f.version}`,
    approvalRef: approved ? `${f.libraryName ?? "Material Library"} ${f.version} · duyệt ${f.approvedDate ?? "(không ghi ngày)"}`.slice(0, 200) : null,
    fileContentApproved: approved,
    materials: f.materials.map((m) => {
      if (!uniqueCodes(m.sections)) errors.push(`${m.code}: mỗi nhóm F01–F08 chỉ được xuất hiện một lần.`);
      const specs: CanonicalSpec[] = [];
      let unknownSpecs = 0;
      for (const [kind, rec] of [["SPEC", m.technicalSpecifications], ["FEATURE", m.verifiedFeatures]] as const) {
        for (const [key, value] of Object.entries(rec ?? {})) {
          if (value === null || value === undefined || value === "") unknownSpecs++; // unknown: never written
          else specs.push({ kind, key, value });
        }
      }
      return {
        code: m.code,
        tagline: null,
        specs,
        unknownSpecs,
        sections: m.sections.map((s) => {
          const def = sectionDef(s.code)!;
          if (s.section !== def.section) errors.push(`${m.code} ${s.code}: nhóm "${s.section}" không khớp mã ${s.code} (${def.section}).`);
          const fields: CanonicalSection["fields"] = {};
          for (const k of CONTENT_FIELDS) {
            if (k === "verificationRequired") {
              if (s.verificationRequired?.length) fields.verificationRequired = [...s.verificationRequired];
            } else {
              const v = clean((s as Record<string, unknown>)[k] as string | null | undefined);
              if (v) fields[k] = v;
            }
          }
          return { code: s.code, fileApproved: approved && s.contentApproval === "APPROVED", fields };
        }),
      };
    }),
  };
}

export function parseMaterialLibraryJson(raw: string): { ok: true; data: CanonicalLibrary; warnings: string[] } | { ok: false; errors: string[] } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ["Không đọc được JSON (sai cú pháp). Hãy dán nguyên văn nội dung JSON."] };
  }
  const isV2 =
    typeof json === "object" &&
    json !== null &&
    (String((json as { version?: unknown }).version ?? "").startsWith("2") ||
      (Array.isArray((json as { materials?: unknown }).materials) && ((json as { materials: unknown[] }).materials as { sections?: unknown }[]).some((m) => Array.isArray(m?.sections))));
  const issues = (e: z.ZodError) => e.issues.map((i) => `${i.path.join(".") || "JSON"}: ${i.message}`);
  const warnings: string[] = [];
  if (isV2) {
    const p = v2File.safeParse(json);
    if (!p.success) return { ok: false, errors: issues(p.error) };
    const errors: string[] = [];
    const data = fromV2(p.data, errors);
    if (errors.length) return { ok: false, errors };
    if (p.data.importPolicy?.technicalApprovalFromContentApproval === true) {
      warnings.push("Tệp yêu cầu suy ra xác minh kỹ thuật từ duyệt câu chữ: không áp dụng. Xác minh kỹ thuật luôn là bước riêng.");
    }
    return { ok: true, data, warnings };
  }
  const p = v1File.safeParse(json);
  if (!p.success) return { ok: false, errors: issues(p.error) };
  if (p.data.approvalStatus && p.data.approvalStatus !== "DRAFT") {
    warnings.push(`Trạng thái "${p.data.approvalStatus}" trong tệp V1.0 bị bỏ qua: nội dung V1.0 luôn được nhập ở trạng thái Nháp.`);
  }
  return { ok: true, data: fromV1(p.data), warnings };
}

// ---------------------------------------------------------------------------
// Planner
// ---------------------------------------------------------------------------
export const IMPORT_MODES = ["FILL_MISSING", "UPDATE_SELECTED", "REPLACE_MATERIAL"] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];
export const IMPORT_MODE_LABEL: Record<ImportMode, string> = {
  FILL_MISSING: "Chỉ bổ sung nội dung còn thiếu",
  UPDATE_SELECTED: "Cập nhật đầu mục được chọn",
  REPLACE_MATERIAL: "Thay thế nội dung thương mại của chất liệu được chọn",
};
export type ImportOptions = { mode: ImportMode; selectedSections?: string[]; selectedMaterials?: string[]; approveContent?: boolean };

export type CurrentSection = { id: string; materialCode: string; code: string; contentApproval: string; technicalVerification: string } & Record<ContentField, string | string[] | null>;
export type CurrentSpec = { materialCode: string; kind: string; key: string; value: unknown; status: string };
export type CurrentClaim = { materialCode: string; kind: string; section: string | null; text: string; status: string };

export type SectionAction = "NONE" | "FILL" | "UPDATE" | "APPROVE_ONLY" | "SKIP_APPROVED" | "NOT_SELECTED";
export type SectionPlan = {
  key: string;
  id: string;
  materialCode: MaterialCode;
  code: SectionCode;
  name: string;
  action: SectionAction;
  changes: { field: ContentField; label: string; from: string | null; to: string }[];
  /** Fields to send (only changed ones). */
  write: Partial<Record<ContentField, string | string[]>>;
  approveAfter: boolean;
  currentApproval: string;
  resetsTechnical: boolean;
};
export type SpecPlan = { materialCode: MaterialCode; kind: "SPEC" | "FEATURE"; key: string; action: "SET" | "NONE" | "SKIP_VERIFIED"; value: unknown };
export type ImportPlan = {
  format: CanonicalLibrary["format"];
  label: string;
  approvalRef: string | null;
  fileContentApproved: boolean;
  mode: ImportMode;
  sections: SectionPlan[];
  specs: SpecPlan[];
  unknownSpecs: number;
  taglines: { materialCode: MaterialCode; text: string }[];
  summary: { changedSections: number; changedFields: number; approvals: number; skippedApproved: number; notSelected: number; unchanged: number; specsSet: number; specsSkippedVerified: number };
};

const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
const same = (a: unknown, b: unknown) => (Array.isArray(a) || Array.isArray(b) ? JSON.stringify(a ?? []) === JSON.stringify(b ?? []) : (a ?? null) === (b ?? null));
const show = (v: unknown) => (isEmpty(v) ? null : Array.isArray(v) ? v.join(", ") : String(v));

export function planMaterialImport(lib: CanonicalLibrary, current: { sections: CurrentSection[]; specs: CurrentSpec[]; claims: CurrentClaim[] }, opt: ImportOptions): ImportPlan {
  const sections: SectionPlan[] = [];
  const specs: SpecPlan[] = [];
  const taglines: ImportPlan["taglines"] = [];
  let unknownSpecs = 0;
  for (const m of lib.materials) {
    for (const s of m.sections) {
      const cur = current.sections.find((c) => c.materialCode === m.code && c.code === s.code);
      if (!cur) continue; // the 24 groups are seeded; a missing row is reported by the caller
      const key = `${m.code}:${s.code}`;
      const inScope =
        opt.mode === "FILL_MISSING" ? true : opt.mode === "UPDATE_SELECTED" ? (opt.selectedSections ?? []).includes(key) : (opt.selectedMaterials ?? []).includes(m.code);
      const base = { key, id: cur.id, materialCode: m.code, code: s.code, name: (cur.name as string) ?? sectionDef(s.code)!.name, currentApproval: cur.contentApproval };
      if (!inScope) {
        sections.push({ ...base, action: "NOT_SELECTED", changes: [], write: {}, approveAfter: false, resetsTechnical: false });
        continue;
      }
      const write: SectionPlan["write"] = {};
      for (const [field, value] of Object.entries(s.fields) as [ContentField, string | string[]][]) {
        const from = cur[field];
        if (opt.mode === "FILL_MISSING" ? isEmpty(from) : !same(from, value)) write[field] = value;
      }
      const hasContent = !isEmpty(cur.headline) || !isEmpty(cur.shortDescription);
      if (opt.mode === "FILL_MISSING" && cur.contentApproval === "APPROVED" && hasContent && Object.keys(write).length) {
        sections.push({ ...base, action: "SKIP_APPROVED", changes: [], write: {}, approveAfter: false, resetsTechnical: false });
        continue;
      }
      const after = { ...cur, ...write } as Record<string, unknown>;
      const matchesFile = Object.entries(s.fields).every(([f, v]) => same(after[f], v));
      const approveAfter =
        Boolean(opt.approveContent) && lib.fileContentApproved && s.fileApproved && matchesFile && !isEmpty(after.headline) && !isEmpty(after.shortDescription) &&
        (Object.keys(write).length > 0 || cur.contentApproval !== "APPROVED");
      const changes = (Object.keys(write) as ContentField[]).map((f) => ({ field: f, label: CONTENT_FIELD_LABEL[f], from: show(cur[f]), to: show(write[f])! }));
      const action: SectionAction = changes.length ? (opt.mode === "FILL_MISSING" ? "FILL" : "UPDATE") : approveAfter ? "APPROVE_ONLY" : "NONE";
      sections.push({ ...base, action, changes, write, approveAfter, resetsTechnical: changes.length > 0 && cur.technicalVerification !== "PENDING" });
    }
    unknownSpecs += m.unknownSpecs;
    for (const sp of m.specs) {
      const cur = current.specs.find((c) => c.materialCode === m.code && c.kind === sp.kind && c.key === sp.key);
      specs.push({ materialCode: m.code, kind: sp.kind, key: sp.key, value: sp.value, action: cur?.status === "VERIFIED" ? "SKIP_VERIFIED" : cur && same(cur.value, sp.value) ? "NONE" : "SET" });
    }
    if (m.tagline && !current.claims.some((c) => c.materialCode === m.code && c.section === "TAGLINE" && c.text === m.tagline && c.status !== "ARCHIVED")) {
      taglines.push({ materialCode: m.code, text: m.tagline });
    }
  }
  const changed = sections.filter((s) => s.changes.length);
  return {
    format: lib.format,
    label: lib.label,
    approvalRef: lib.approvalRef,
    fileContentApproved: lib.fileContentApproved,
    mode: opt.mode,
    sections,
    specs,
    unknownSpecs,
    taglines,
    summary: {
      changedSections: changed.length,
      changedFields: changed.reduce((n, s) => n + s.changes.length, 0),
      approvals: sections.filter((s) => s.approveAfter).length,
      skippedApproved: sections.filter((s) => s.action === "SKIP_APPROVED").length,
      notSelected: sections.filter((s) => s.action === "NOT_SELECTED").length,
      unchanged: sections.filter((s) => s.action === "NONE").length,
      specsSet: specs.filter((s) => s.action === "SET").length,
      specsSkippedVerified: specs.filter((s) => s.action === "SKIP_VERIFIED").length,
    },
  };
}

/** Number of writes an import would make (0 = nothing to do). */
export const planWrites = (p: ImportPlan) => p.sections.filter((s) => s.changes.length || s.approveAfter).length + p.summary.specsSet + p.taglines.length;
