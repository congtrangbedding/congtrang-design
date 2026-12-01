/**
 * Master Artwork Library (Phase 05). Records are derived from Phase 04 approvals by the database (no second
 * approval workflow). Library-scale volumes (tens–hundreds) are filtered in memory after one query.
 */
import { createHash } from "node:crypto";
import { candidateStorage } from "@/lib/storage/supabase";
import type { SignedUrlStorage } from "@/lib/storage/types";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";
import { MATERIALS, readmeVi, validateManifest, verifyPackage, type Manifest, type ManifestArtwork } from "./manifest";
import { buildZip } from "./zip";

export type LibraryDeps = { candidateStorage?: (client: HomiesClient) => SignedUrlStorage };
export const PRINT_STATUS_LABEL: Record<string, string> = {
  DIGITAL_QC_PASSED: "Đạt QC số (chưa kiểm tra in)",
  PRINT_SPEC_CHECKED: "Đã đối chiếu thông số nhà in",
  PRINT_SAMPLE_PENDING: "Chờ mẫu in thử",
  PRINT_SAMPLE_APPROVED: "Mẫu in thử đã duyệt",
};
export const MASTER_STATUS_LABEL: Record<string, string> = { ACTIVE: "Đã phê duyệt", REVOKED: "Đã thu hồi phê duyệt", ARCHIVED: "Đã lưu trữ" };

const SELECT = `*, collection:MasterCollection(id, code, name, expectedCount),
  approval:ArtworkApproval!MasterArtwork_currentApprovalId_fkey(id, approvedAt, approvedBy, sha256, printValidation, versionId, founderEvaluationId, qcReportId, aiEvaluationIds,
    version:ArtworkVersion(id, versionNumber, width, height, mimeType, fileSizeBytes, previewKey, storageKey, provider, model, kind),
    founder:FounderArtworkEvaluation(aestheticScore, commercialScore, confidence)),
  plan:ArtworkPlan(designCode, exactText, widthCm, heightCm, aspectRatio, shape),
  project:DesignProject(id, code, name, collectionName, productType)`;

type Version = Pick<Tables<"ArtworkVersion">, "id" | "versionNumber" | "width" | "height" | "mimeType" | "fileSizeBytes" | "previewKey" | "storageKey" | "provider" | "model" | "kind">;
export type LibraryItem = Tables<"MasterArtwork"> & {
  collection: { id: string; code: string; name: string; expectedCount: number } | null;
  approval:
    | (Pick<Tables<"ArtworkApproval">, "id" | "approvedAt" | "approvedBy" | "sha256" | "printValidation" | "versionId" | "founderEvaluationId" | "qcReportId" | "aiEvaluationIds"> & {
        version: Version;
        founder: { aestheticScore: number; commercialScore: number; confidence: string } | null;
      })
    | null;
  plan: Pick<Tables<"ArtworkPlan">, "designCode" | "exactText" | "widthCm" | "heightCm" | "aspectRatio" | "shape">;
  project: Pick<Tables<"DesignProject">, "id" | "code" | "name" | "collectionName" | "productType">;
};

export type LibraryFilters = {
  q?: string;
  line?: string;
  collection?: string;
  style?: string;
  tag?: string;
  from?: string;
  to?: string;
  minScore?: number;
  print?: string;
  status?: "ACTIVE" | "ALL" | "REVOKED" | "ARCHIVED";
  sort?: "newest" | "oldest" | "score" | "code";
  page?: number;
  pageSize?: number;
};

const norm = (s: string | null | undefined) => (s ?? "").normalize("NFC").toLowerCase();
const founderAvg = (i: LibraryItem) => (i.approval?.founder ? (i.approval.founder.aestheticScore + i.approval.founder.commercialScore) / 2 : null);

export async function loadLibrary(client: HomiesClient): Promise<LibraryItem[]> {
  return assertOk(await client.from("MasterArtwork").select(SELECT).order("createdAt", { ascending: false }).limit(2000)) as unknown as LibraryItem[];
}

/** Pure filtering/sorting/pagination (exported for tests). */
export function filterLibrary(items: LibraryItem[], f: LibraryFilters) {
  const status = f.status ?? "ACTIVE";
  let rows = items.filter((i) => (status === "ALL" ? true : i.status === status));
  if (f.line) rows = rows.filter((i) => i.productLineCode === f.line);
  if (f.collection) rows = rows.filter((i) => i.collection?.code === f.collection);
  if (f.style) rows = rows.filter((i) => norm(i.style).includes(norm(f.style)));
  if (f.tag) rows = rows.filter((i) => i.tags.some((t) => norm(t) === norm(f.tag)));
  if (f.print) rows = rows.filter((i) => i.printStatus === f.print);
  if (f.from) rows = rows.filter((i) => i.approval && i.approval.approvedAt >= f.from!);
  if (f.to) rows = rows.filter((i) => i.approval && i.approval.approvedAt.slice(0, 10) <= f.to!);
  if (f.minScore !== undefined && Number.isFinite(f.minScore)) rows = rows.filter((i) => (founderAvg(i) ?? -1) >= f.minScore!);
  if (f.q) {
    const q = norm(f.q);
    rows = rows.filter((i) => [i.code, i.title, i.plan.exactText, i.plan.designCode, i.project.name, i.collection?.code, i.collection?.name, i.style, ...i.tags].some((x) => norm(x).includes(q)));
  }
  const sort = f.sort ?? "newest";
  rows.sort((a, b) =>
    sort === "code" ? a.code.localeCompare(b.code)
    : sort === "score" ? (founderAvg(b) ?? -1) - (founderAvg(a) ?? -1)
    : sort === "oldest" ? (a.approval?.approvedAt ?? a.createdAt).localeCompare(b.approval?.approvedAt ?? b.createdAt)
    : (b.approval?.approvedAt ?? b.createdAt).localeCompare(a.approval?.approvedAt ?? a.createdAt),
  );
  const pageSize = f.pageSize ?? 24;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(1, f.page ?? 1), pages);
  return { total: rows.length, page, pages, rows: rows.slice((page - 1) * pageSize, page * pageSize) };
}

export function lineCounts(items: LibraryItem[]) {
  return Object.fromEntries(PRODUCT_LINE_CODES.map((c) => [c, items.filter((i) => i.status === "ACTIVE" && i.productLineCode === c).length]));
}

export async function getMasterDetail(client: HomiesClient, code: string) {
  const item = assertOk(await client.from("MasterArtwork").select(SELECT).eq("code", code).maybeSingle()) as unknown as LibraryItem | null;
  if (!item) return null;
  const [approvals, events, exports, related, brief] = await Promise.all([
    client.from("ArtworkApproval").select("*, version:ArtworkVersion(versionNumber)").eq("artworkPlanId", item.artworkPlanId).order("approvedAt", { ascending: false }),
    client.from("MasterArtworkEvent").select("*").eq("masterArtworkId", item.id).order("createdAt", { ascending: false }),
    client.from("ArtworkExportEvent").select("*").or(`masterArtworkId.eq.${item.id}${item.collectionId ? `,collectionId.eq.${item.collectionId}` : ""}`).order("createdAt", { ascending: false }).limit(50),
    item.collectionId ? client.from("MasterArtwork").select("id, code, title, status").eq("collectionId", item.collectionId).neq("id", item.id) : Promise.resolve({ data: [], error: null }),
    client.from("DesignBrief").select("id, version, status, approvedAt").eq("id", item.briefId).single(),
  ]);
  const versionId = item.approval?.versionId ?? null;
  const [qc, ai, founder, versions] = versionId
    ? await Promise.all([
        item.approval?.qcReportId ? client.from("ArtworkQcReport").select("*").eq("id", item.approval.qcReportId).single() : Promise.resolve({ data: null, error: null }),
        client.from("ArtworkAiEvaluation").select("*").eq("versionId", versionId).eq("status", "COMPLETED").order("createdAt"),
        client.from("FounderArtworkEvaluation").select("*").eq("versionId", versionId).order("createdAt", { ascending: false }),
        client.from("ArtworkVersion").select("id, versionNumber, kind, provider, model, createdAt, parentVersionId, candidateId").eq("artworkPlanId", item.artworkPlanId).order("createdAt"),
      ])
    : [{ data: null }, { data: [] }, { data: [] }, { data: [] }];
  return {
    item,
    approvals: assertOk(approvals),
    events: assertOk(events),
    exports: assertOk(exports),
    related: (related.data ?? []) as { id: string; code: string; title: string; status: string }[],
    brief: assertOk(brief),
    qc: qc.data as Tables<"ArtworkQcReport"> | null,
    ai: (ai.data ?? []) as Tables<"ArtworkAiEvaluation">[],
    founder: (founder.data ?? []) as Tables<"FounderArtworkEvaluation">[],
    versions: (versions.data ?? []) as Pick<Tables<"ArtworkVersion">, "id" | "versionNumber" | "kind" | "provider" | "model" | "createdAt" | "parentVersionId" | "candidateId">[],
  };
}

export async function listCollections(client: HomiesClient) {
  const [cols, items] = await Promise.all([client.from("MasterCollection").select("*").order("createdAt", { ascending: false }), loadLibrary(client)]);
  return assertOk(cols).map((c) => {
    const members = items.filter((i) => i.collectionId === c.id);
    const approved = members.filter((i) => i.status === "ACTIVE" && i.approval).length;
    return { ...c, members, approved, complete: approved === c.expectedCount };
  });
}

// ---------------------------------------------------------------------------
// Founder operations
// ---------------------------------------------------------------------------
async function rpc<T>(p: PromiseLike<{ data: T | null; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw toDomainError(error as never);
  return data as T;
}
export const updateMasterMetadata = (c: HomiesClient, a: { id: string; title: string; style: string | null; tags: string[] }) =>
  rpc<Tables<"MasterArtwork">>(c.rpc("update_master_metadata", { p_id: a.id, p_title: a.title, p_style: (a.style ?? "") as string, p_tags: a.tags }).single());
export const setPrintStatus = (c: HomiesClient, a: { id: string; status: string; note: string | null; detail?: Record<string, unknown> }) =>
  rpc<Tables<"MasterArtwork">>(c.rpc("set_master_print_status", { p_id: a.id, p_status: a.status, p_note: (a.note ?? "") as string, p_detail: (a.detail ?? {}) as never }).single());
export const archiveMaster = (c: HomiesClient, a: { id: string; archive: boolean; reason: string }) =>
  rpc<Tables<"MasterArtwork">>(c.rpc("archive_master_artwork", { p_id: a.id, p_archive: a.archive, p_reason: a.reason }).single());

export async function recordExport(client: HomiesClient, e: { kind: string; profile: "INTERNAL" | "EXTERNAL"; masterId?: string | null; collectionId?: string | null; files: { path: string; sha256: string; bytes: number }[]; manifest?: unknown; status: "COMPLETED" | "FAILED"; error?: string }) {
  return rpc<Tables<"ArtworkExportEvent">>(
    client
      .rpc("record_export", {
        p_kind: e.kind,
        p_profile: e.profile,
        p_master_id: (e.masterId ?? null) as string,
        p_collection_id: (e.collectionId ?? null) as string,
        p_files: e.files as never,
        p_manifest: (e.manifest ?? null) as never,
        p_status: e.status,
        p_error: (e.error ?? "") as string,
      })
      .single(),
  );
}

// ---------------------------------------------------------------------------
// Packages (individual artwork or complete collection)
// ---------------------------------------------------------------------------
const sha256 = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const extOf = (mime: string) => (mime === "image/jpeg" ? "jpg" : mime === "image/webp" ? "webp" : "png");

export function manifestFor(items: LibraryItem[], opts: { profile: "INTERNAL" | "EXTERNAL"; collection: Tables<"MasterCollection"> | null; now?: Date }): Manifest {
  const ready = items.filter((i) => i.status === "ACTIVE" && i.approval).sort((a, b) => a.plan.designCode.localeCompare(b.plan.designCode));
  const first = items[0]!;
  const artworks: ManifestArtwork[] = ready.map((i) => ({
    artwork_id: i.code,
    title: i.title,
    approved_version_id: i.approval!.versionId,
    approval_id: i.approval!.id,
    approved_at: i.approval!.approvedAt,
    filename: `artworks/${i.code}.${extOf(i.approval!.version.mimeType)}`,
    mime_type: i.approval!.version.mimeType as ManifestArtwork["mime_type"],
    exact_text: i.plan.exactText,
    width_cm: Number(i.plan.widthCm),
    height_cm: Number(i.plan.heightCm),
    aspect_ratio: i.plan.aspectRatio,
    shape: i.plan.shape,
    pixel_width: i.approval!.version.width,
    pixel_height: i.approval!.version.height,
    file_size_bytes: i.approval!.version.fileSizeBytes,
    sha256: i.approval!.sha256,
    approval_status: "APPROVED",
    print_validation_status: i.printStatus as ManifestArtwork["print_validation_status"],
  }));
  return validateManifest({
    schema_version: "1.0",
    brand: "HOMIES",
    profile: opts.profile,
    generated_at: (opts.now ?? new Date()).toISOString(),
    collection_id: opts.collection?.code ?? null,
    collection_name: opts.collection?.name ?? null,
    product_line: first.productLineCode,
    product_type: opts.collection?.productType ?? first.project.productType,
    expected_artwork_count: opts.collection?.expectedCount ?? 1,
    approved_artwork_count: artworks.length,
    collection_identity: opts.collection?.identity ?? null,
    artworks,
    supported_materials: ["BALI", "CUU", "SILICON"],
    material_names: MATERIALS,
    downstream: { commercial_image_size_px: "800x800", note: "Kích thước ảnh thương mại ở bước mockup, không áp dụng cho Master Artwork. Không có tích hợp tự động: bàn giao bằng gói tệp này." },
  });
}

/** Internal-only quality summary (founder scores, AI summaries, QC status). Never in an EXTERNAL package. */
async function qualitySummary(client: HomiesClient, items: LibraryItem[]) {
  const out = [];
  for (const i of items) {
    const vid = i.approval!.versionId;
    const [{ data: ai }, { data: qc }] = await Promise.all([
      client.from("ArtworkAiEvaluation").select("provider, model, mode, aestheticScore, commercialScore, confidence, createdAt").eq("versionId", vid).eq("status", "COMPLETED"),
      client.from("ArtworkQcReport").select("status, createdAt").eq("id", i.approval!.qcReportId).maybeSingle(),
    ]);
    out.push({ artwork_id: i.code, founder: i.approval!.founder, ai_evaluations: ai ?? [], technical_qc: qc, print_validation_status: i.printStatus });
  }
  return { schema_version: "1.0", note: "Nội bộ HOMIES — không gửi nhà cung cấp.", artworks: out };
}

export type BuiltPackage = { name: string; manifest: Manifest; files: { path: string; data: Buffer; sha256: string }[]; totalBytes: number; target: { masterId: string | null; collectionId: string | null } };

/**
 * Reads every approved original (one at a time), verifies its SHA-256 against the approval, and builds the package.
 * A missing artwork, a revoked approval or a checksum mismatch fails the export (recorded as FAILED).
 */
export async function buildPackage(
  client: HomiesClient,
  args: { masterCode?: string; collectionCode?: string; profile: "INTERNAL" | "EXTERNAL"; kind: "COLLECTION_PACKAGE" | "HANDOVER" },
  deps: LibraryDeps = {},
): Promise<BuiltPackage> {
  let items: LibraryItem[];
  let collection: Tables<"MasterCollection"> | null = null;
  if (args.collectionCode) {
    collection = assertOk(await client.from("MasterCollection").select("*").eq("code", args.collectionCode).maybeSingle());
    if (!collection) throw new DomainError("Không tìm thấy bộ sưu tập.");
    items = (await loadLibrary(client)).filter((i) => i.collectionId === collection!.id);
  } else {
    const one = (await loadLibrary(client)).find((i) => i.code === args.masterCode);
    if (!one) throw new DomainError("Không tìm thấy Master Artwork.");
    items = [one];
  }
  const target = { masterId: args.collectionCode ? null : items[0]!.id, collectionId: collection?.id ?? null };
  const fail = async (message: string) => {
    await recordExport(client, { kind: args.kind, profile: args.profile, ...target, files: [], status: "FAILED", error: message }).catch(() => undefined);
    throw new DomainError(message);
  };
  const ready = items.filter((i) => i.status === "ACTIVE" && i.approval).sort((a, b) => a.plan.designCode.localeCompare(b.plan.designCode));
  const expected = collection?.expectedCount ?? 1;
  if (ready.length !== expected) await fail(`Chưa đủ artwork đã phê duyệt: ${ready.length}/${expected}. Không bàn giao gói thiếu.`);
  let manifest: Manifest;
  try {
    manifest = manifestFor(ready, { profile: args.profile, collection });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Manifest không hợp lệ.");
  }
  const store = (deps.candidateStorage ?? candidateStorage)(client);
  const files: BuiltPackage["files"] = [];
  for (const [n, i] of ready.entries()) {
    let data: Buffer;
    try {
      data = await store.get(i.approval!.version.storageKey);
    } catch {
      return fail(`Không đọc được tệp gốc của ${i.code}. Gói không được tạo.`);
    }
    const s = sha256(data);
    if (s !== i.approval!.sha256) return fail(`Checksum tệp gốc ${i.code} không khớp bản đã phê duyệt.`);
    files.push({ path: manifest.artworks[n]!.filename, data, sha256: s });
  }
  const problems = verifyPackage(manifest, files);
  if (problems.length) return fail(problems.join("; "));
  const add = (path: string, text: string) => {
    const data = Buffer.from(text, "utf8");
    files.push({ path, data, sha256: sha256(data) });
  };
  add("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
  add("README.md", readmeVi(manifest));
  if (args.profile === "INTERNAL") add("quality-summary.json", `${JSON.stringify(await qualitySummary(client, ready), null, 2)}\n`);
  const name = collection?.code ?? items[0]!.code;
  return { name, manifest, files, totalBytes: files.reduce((s, f) => s + f.data.length, 0), target };
}

export async function packageZip(client: HomiesClient, args: Parameters<typeof buildPackage>[1], maxBytes: number, deps: LibraryDeps = {}) {
  const pkg = await buildPackage(client, args, deps);
  const target = pkg.target;
  const fileList = pkg.files.map((f) => ({ path: `${pkg.name}/${f.path}`, sha256: f.sha256, bytes: f.data.length }));
  if (pkg.totalBytes > maxBytes) {
    await recordExport(client, { kind: args.kind, profile: args.profile, ...target, files: fileList, manifest: pkg.manifest, status: "FAILED", error: `Gói ${(pkg.totalBytes / 1048576).toFixed(1)} MB vượt giới hạn ZIP ${(maxBytes / 1048576).toFixed(1)} MB: dùng tải từng tệp.` });
    throw new DomainError(`Gói ${(pkg.totalBytes / 1048576).toFixed(1)} MB vượt giới hạn tải ZIP ${(maxBytes / 1048576).toFixed(1)} MB của máy chủ. Hãy tải từng tệp ở trang gói (checksum trong manifest).`);
  }
  const zip = buildZip(pkg.files.map((f) => ({ path: `${pkg.name}/${f.path}`, data: f.data })));
  await recordExport(client, { kind: args.kind, profile: args.profile, ...target, files: fileList, manifest: pkg.manifest, status: "COMPLETED" });
  return { zip, name: pkg.name, manifest: pkg.manifest };
}

/** Release dashboard metrics: actual counts with explicit denominators (no estimates presented as facts). */
export async function releaseMetrics(client: HomiesClient) {
  const [projects, candidates, masters, collections, approvals, usage, month, storage] = await Promise.all([
    client.from("DesignProject").select("id, status"),
    client.from("ArtworkCandidate").select("id, status"),
    client.from("MasterArtwork").select("id, status, collectionId"),
    client.from("MasterCollection").select("id, expectedCount"),
    client.from("ArtworkApproval").select("id, artworkPlanId, status"),
    client.from("AiUsageLog").select("status, actualCostVnd, estimatedCostVnd, chargeAssumed, provider"),
    client.rpc("ai_usage_month"),
    client.rpc("homies_storage_usage"),
  ]);
  const ms = assertOk(masters);
  const active = ms.filter((m) => m.status === "ACTIVE");
  const cols = assertOk(collections);
  const complete = cols.filter((c) => active.filter((m) => m.collectionId === c.id).length === c.expectedCount).length;
  const cands = assertOk(candidates);
  const reviewedPlans = new Set(assertOk(approvals).map((a) => a.artworkPlanId));
  const charged = assertOk(usage).filter((u) => (u.provider === "OPENAI" || u.provider === "GEMINI") && (u.status === "SUCCEEDED" || (u.status === "FAILED" && u.chargeAssumed)));
  const totalCost = charged.reduce((s, u) => s + (u.actualCostVnd ?? u.estimatedCostVnd), 0);
  const m = (month.data ?? {}) as { reservedVnd?: number; spentVnd?: number; budgetVnd?: number };
  const st = (storage.data ?? {}) as { buckets?: Record<string, { bytes: number }>; approvedOriginalBytes?: number; candidateOriginalBytes?: number; candidatePreviewBytes?: number; quotaBytes?: number };
  return {
    activeProjects: assertOk(projects).length,
    candidates: cands.filter((c) => !["REJECTED", "ARCHIVED"].includes(c.status)).length,
    awaitingReview: cands.filter((c) => c.status === "SELECTED_FOR_REVIEW").length,
    approvedMasters: active.length,
    collections: cols.length,
    completeCollections: complete,
    approvalRate: { approved: active.length, candidates: cands.length, rate: cands.length ? Math.round((active.length / cands.length) * 1000) / 10 : null },
    everApprovedPlans: reviewedPlans.size,
    costPerApproved: active.length ? Math.round(totalCost / active.length) : null,
    recordedAiCostVnd: totalCost,
    reservedVnd: Number(m.reservedVnd ?? 0),
    storage: {
      referencesBytes: Number(st.buckets?.["homies-references"]?.bytes ?? 0),
      previewsBytes: Number(st.buckets?.["homies-previews"]?.bytes ?? 0),
      candidatesBytes: Number(st.buckets?.["homies-candidates"]?.bytes ?? 0),
      approvedBytes: Number(st.approvedOriginalBytes ?? 0),
      quotaBytes: Number(st.quotaBytes ?? 0),
    },
  };
}
