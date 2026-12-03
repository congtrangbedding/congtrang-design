/**
 * Smart Option Catalog (server). Zero AI: catalog reads, local relations, approved-memory retrieval and option
 * discovery from CONFIRMED DNA metadata. Options are archived, never deleted (project snapshots copy their names).
 */
import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { displayThumbUrls } from "@/modules/knowledge/references";
import { latestScores } from "@/modules/knowledge/scores";
import { loadCandidates } from "./context";
import { scoreReference } from "./retrieval";
import { OPTION_CATEGORIES, OPTION_STATUSES, findDuplicate, optionKey, type CatalogOption, type OptionCategory } from "./brief-options";

const COLUMNS = "id, category, key, nameVi, description, productLines, relatedThemes, relatedStyles, tags, aliases, attributes, source, status, sortOrder";

export async function listCatalog(client: HomiesClient, opts: { includeInactive?: boolean } = {}): Promise<CatalogOption[]> {
  let q = client.from("CreativeOption").select(COLUMNS).order("category").order("sortOrder").order("nameVi").limit(2000);
  if (!opts.includeInactive) q = q.eq("status", "ACTIVE");
  return assertOk(await q) as unknown as CatalogOption[];
}

/** Catalog version (part of the AI Auto Brief cache key): changes whenever an option changes. */
export async function catalogVersion(client: HomiesClient): Promise<string> {
  const { data } = await client.from("CreativeOption").select("updatedAt").order("updatedAt", { ascending: false }).limit(1);
  const { count } = await client.from("CreativeOption").select("id", { count: "exact", head: true });
  return `${count ?? 0}@${data?.[0]?.updatedAt ?? "0"}`;
}

const list = z.array(z.string().trim().min(1).max(160)).max(30).default([]);
export const optionInputSchema = z.object({
  category: z.enum(OPTION_CATEGORIES),
  nameVi: z.string().trim().min(1, "Bắt buộc nhập tên.").max(160),
  description: z.string().trim().max(500).default(""),
  productLines: list,
  relatedThemes: list,
  relatedStyles: list,
  tags: list,
  aliases: list,
  hex: z.array(z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Mã màu dạng #RRGGBB")).max(8).default([]),
  sortOrder: z.number().int().min(0).max(9999).default(100),
});
export type OptionInput = z.input<typeof optionInputSchema>;

function issues(e: z.ZodError) {
  return e.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}

export async function createOption(client: HomiesClient, input: OptionInput, source: "USER" | "APPROVED_REFERENCE" = "USER") {
  const p = optionInputSchema.safeParse(input);
  if (!p.success) throw new DomainError(`Lựa chọn chưa hợp lệ: ${issues(p.error)}`);
  const existing = await listCatalog(client, { includeInactive: true });
  const dup = findDuplicate(existing, p.data.category, p.data.nameVi);
  if (dup) throw new DomainError(`Đã có lựa chọn “${dup.nameVi}” (${dup.status}) trùng tên hoặc tên gọi khác. Hãy sửa lựa chọn đó thay vì tạo bản trùng.`);
  const { hex, ...rest } = p.data;
  return assertOk(
    await client
      .from("CreativeOption")
      .insert({ ...rest, nameVi: rest.nameVi.normalize("NFC"), key: optionKey(rest.nameVi), relatedThemes: rest.relatedThemes.map(optionKey), relatedStyles: rest.relatedStyles.map(optionKey), attributes: (hex.length ? { hex } : {}) as never, source, status: source === "USER" ? "ACTIVE" : "PENDING_REVIEW" })
      .select(COLUMNS)
      .single(),
  );
}

export async function updateOption(client: HomiesClient, id: string, input: OptionInput) {
  const p = optionInputSchema.safeParse(input);
  if (!p.success) throw new DomainError(`Lựa chọn chưa hợp lệ: ${issues(p.error)}`);
  const existing = await listCatalog(client, { includeInactive: true });
  const dup = findDuplicate(existing.filter((o) => o.id !== id), p.data.category, p.data.nameVi);
  if (dup) throw new DomainError(`Tên trùng với lựa chọn “${dup.nameVi}”.`);
  const cur = existing.find((o) => o.id === id);
  if (!cur) throw new DomainError("Không tìm thấy lựa chọn.");
  const { hex, ...rest } = p.data;
  const { error } = await client
    .from("CreativeOption")
    .update({ ...rest, nameVi: rest.nameVi.normalize("NFC"), relatedThemes: rest.relatedThemes.map(optionKey), relatedStyles: rest.relatedStyles.map(optionKey), attributes: { ...cur.attributes, ...(hex.length ? { hex } : {}) } as never })
    .eq("id", id);
  if (error) throw toDomainError(error);
}

/** Approve / reject / archive / restore. Never deletes (existing project snapshots keep their copied names). */
export async function setOptionStatus(client: HomiesClient, id: string, status: (typeof OPTION_STATUSES)[number]) {
  if (!(OPTION_STATUSES as readonly string[]).includes(status)) throw new DomainError("Trạng thái không hợp lệ.");
  const { error } = await client.from("CreativeOption").update({ status }).eq("id", id);
  if (error) throw toDomainError(error);
}

/**
 * Discovery from approved DNA metadata (no AI call): styles, secondary styles and decorative motifs confirmed on
 * Golden / Positive references become PENDING_REVIEW options when not already in the catalog (key or alias).
 * Commercial hypotheses are never promoted.
 */
export async function discoverOptions(client: HomiesClient): Promise<number> {
  const refs = assertOk(
    await client
      .from("ReferenceArtwork")
      .select("id, style, secondaryStyles, decorativeMotifs, classification, dnaConfirmedAt, productLine:ProductLine(code)")
      .in("classification", ["GOLDEN_REFERENCE", "POSITIVE_REFERENCE"])
      .limit(500),
  );
  const catalog = await listCatalog(client, { includeInactive: true });
  const seen = new Set<string>();
  let created = 0;
  for (const r of refs) {
    const line = (r.productLine as unknown as { code: string } | null)?.code;
    const candidates: [OptionCategory, string][] = [
      ...(r.style ? [["DESIGN_STYLE", r.style] as [OptionCategory, string]] : []),
      ...(r.dnaConfirmedAt ? (r.secondaryStyles ?? []).map((s) => ["DESIGN_STYLE", s] as [OptionCategory, string]) : []),
      ...(r.dnaConfirmedAt ? (r.decorativeMotifs ?? []).map((m) => ["DECORATIVE_MOTIF", m] as [OptionCategory, string]) : []),
    ];
    for (const [cat, raw] of candidates) {
      const nameVi = raw.normalize("NFC").replace(/\s+/g, " ").trim();
      const k = `${cat}:${optionKey(nameVi)}`;
      if (!nameVi || nameVi.length > 160 || seen.has(k) || findDuplicate(catalog, cat, nameVi)) continue;
      seen.add(k);
      const { error } = await client.from("CreativeOption").insert({
        category: cat,
        key: optionKey(nameVi),
        nameVi,
        description: "Phát hiện từ DNA tham chiếu đã xác nhận: chờ bạn duyệt.",
        productLines: line ? [line] : [],
        source: "APPROVED_REFERENCE",
        status: "PENDING_REVIEW",
        referenceArtworkId: r.id,
      });
      if (!error) created++;
    }
  }
  return created;
}

export type MemorySuggestion = {
  id: string;
  title: string;
  classification: string;
  style: string | null;
  score: number | null;
  learningValue: number | null;
  reasons: string[];
  thumbUrl: string | null;
  normalized: boolean;
  /** Confirmed product palette only (flat artwork, or measured on a normalized product); never floor / furniture colours. */
  palette: string[];
};

/**
 * Approved HOMIES Memory for the brief: relevant Golden / Positive references (line, theme words, style, tags,
 * confirmed subject / motifs), favouring Smart Score and learning value without ranking by score alone, at most two
 * per style (diversity). Negative references are returned separately as warnings. Thumbnails are short-lived signed
 * URLs for signed-in members only.
 */
export async function memorySuggestions(client: HomiesClient, q: { productLine: string; theme: string; style?: string | null; tags?: string[] }) {
  const { references } = await loadCandidates(client);
  const project = { productLineCode: q.productLine, theme: [q.theme, ...(q.tags ?? [])].join(" "), preferredStyle: q.style ?? null, collectionName: null, name: null };
  const rows = await client.from("ReferenceArtwork").select("id, sha256, normalizationId, thumbKey, previewKey, colorPalette, imageType").in("id", references.map((r) => r.id));
  const meta = new Map((rows.data ?? []).map((r) => [r.id, r]));
  const scores = await latestScores(client, (rows.data ?? []).map((r) => ({ id: r.id, sha256: r.sha256, normalizationId: r.normalizationId })));
  const scored = references
    .map((r) => {
      const s = scoreReference(r, project);
      const smart = scores.get(r.id) ?? null;
      // Relevance first; quality signals only as a bounded bonus (never "highest score wins").
      const quality = smart?.total != null ? smart.total / 20 + (smart.learningValue ?? 0) / 2 : 0;
      return { r, rel: s.score, related: s.related, reasons: s.reasons, total: smart?.total ?? null, learning: smart?.learningValue ?? null, rank: s.score + quality };
    })
    .filter((x) => x.related);
  const positives: typeof scored = [];
  const perStyle = new Map<string, number>();
  for (const x of scored.filter((x) => x.r.classification === "GOLDEN_REFERENCE" || x.r.classification === "POSITIVE_REFERENCE").sort((a, b) => b.rank - a.rank)) {
    const st = (x.r.style ?? "—").toLowerCase();
    if ((perStyle.get(st) ?? 0) >= 2) continue;
    perStyle.set(st, (perStyle.get(st) ?? 0) + 1);
    positives.push(x);
    if (positives.length >= 6) break;
  }
  const negatives = scored.filter((x) => x.r.classification === "NEGATIVE_REFERENCE").sort((a, b) => b.rel - a.rel).slice(0, 3);
  const pick = [...positives, ...negatives];
  const thumbs = await displayThumbUrls(client, pick.map((x) => meta.get(x.r.id)!).filter(Boolean));
  const toView = (x: (typeof scored)[number]): MemorySuggestion => ({
    id: x.r.id,
    title: x.r.title,
    classification: x.r.classification,
    style: x.r.style,
    score: x.total,
    learningValue: x.learning,
    reasons: x.reasons,
    thumbUrl: thumbs.urls[x.r.id] ?? null,
    normalized: thumbs.normalized.has(x.r.id),
    palette: (() => {
      const m = meta.get(x.r.id);
      const ok = m && (m.normalizationId || m.imageType === "FLAT_ARTWORK");
      return ok && Array.isArray(m.colorPalette) ? (m.colorPalette as { hex: string }[]).map((c) => c.hex).slice(0, 6) : [];
    })(),
  });
  return { positives: positives.map(toView), negatives: negatives.map(toView) };
}
