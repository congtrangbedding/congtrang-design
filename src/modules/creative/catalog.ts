/**
 * Smart Option Catalog (server). Zero AI: catalog reads, local relations, approved-memory retrieval and option
 * discovery from CONFIRMED DNA metadata. Options are archived, never deleted (project snapshots copy their names).
 */
import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, assertOk, toDomainError } from "@/modules/knowledge/errors";
import { displayThumbUrls } from "@/modules/knowledge/references";
import { latestScores } from "@/modules/knowledge/scores";
import { isCurrentRubric } from "@/modules/dna/smart-score";
import { loadCandidates } from "./context";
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
  /** Smart Score of the CURRENT rubric only (older rubric scores are not compared). */
  score: number | null;
  learningValue: number | null;
  reasons: string[];
  thumbUrl: string | null;
  normalized: boolean;
  /** Which image is shown: confirmed normalized artwork, original flat artwork, or a labelled commercial photo. */
  imageLabel: "Artwork chuẩn hóa" | "Artwork phẳng gốc" | "Ảnh thương mại gốc";
  /** Confirmed product palette only (flat artwork, or measured on a normalized product); never floor / furniture colours. */
  palette: string[];
  /** Ranking breakdown (0–100): theme 40, Smart Score 25, style 20, product line 10, diversity 5. */
  breakdown: { theme: number; smart: number; style: number; line: number; diversity: number; total: number };
};

const fold = (s: string) => ` ${s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/**
 * Smart reference retrieval (V1.2.1), database + application logic only (no AI):
 * 1. THEME filter: a reference must mention the project theme (theme name, aliases, or the characters / motifs /
 *    messages related to the theme in the catalog). A Tết reference is never suggested for a Christmas project just
 *    because both are SEASONAL, unless "Tham khảo chéo chủ đề" is on.
 * 2. Confirmed knowledge with an image: Golden / Positive references with an uploaded original.
 * 3. Rank: theme 40 + Smart Score 25 (current rubric only) + style 20 + product line 10 + diversity 5; at most `limit`.
 * Negative references matching the theme are returned separately, as warnings only.
 */
export async function memorySuggestions(
  client: HomiesClient,
  q: { productLine: string; theme: string; themeKey?: string | null; style?: string | null; secondaryStyles?: string[]; tags?: string[]; crossTheme?: boolean; limit?: number },
) {
  const limit = Math.min(5, Math.max(3, q.limit ?? 5));
  const [{ references }, catalog] = await Promise.all([loadCandidates(client), listCatalog(client)]);
  const themeOpt = catalog.find((o) => o.category === "DESIGN_THEME" && (o.key === q.themeKey || o.nameVi === q.theme));
  const vocabulary = [
    q.theme,
    ...(themeOpt ? [themeOpt.nameVi, ...themeOpt.aliases, ...themeOpt.tags] : []),
    ...catalog.filter((o) => themeOpt && o.relatedThemes.includes(themeOpt.key) && ["CHARACTER", "DECORATIVE_MOTIF", "ARTWORK_MESSAGE", "DESIGN_STYLE"].includes(o.category)).map((o) => o.nameVi),
    ...(q.tags ?? []),
  ]
    .map(fold)
    .filter((t) => t.trim().length >= 3);
  const rows = await client.from("ReferenceArtwork").select("id, sha256, normalizationId, thumbKey, previewKey, colorPalette, imageType").in("id", references.map((r) => r.id));
  const meta = new Map((rows.data ?? []).map((r) => [r.id, r]));
  const scores = await latestScores(client, (rows.data ?? []).map((r) => ({ id: r.id, sha256: r.sha256, normalizationId: r.normalizationId })));
  const styleWanted = [q.style, ...(q.secondaryStyles ?? [])].filter(Boolean).map((x) => fold(x!));

  const evaluate = (r: (typeof references)[number]) => {
    const blob = fold([r.title, r.collection, r.style, r.mainSubject, ...(r.tags ?? []), ...(r.decorativeMotifs ?? []), ...(r.secondaryStyles ?? [])].filter(Boolean).join(" | "));
    const hits = vocabulary.filter((v) => blob.includes(v)).length;
    const theme = Math.round(Math.min(1, hits / 2) * 40);
    const sm = scores.get(r.id);
    const smart = sm && sm.total !== null && isCurrentRubric(sm.rubricVersion) ? Math.round((sm.total / 100) * 25) : 0;
    const refStyles = [r.style, ...(r.secondaryStyles ?? [])].filter(Boolean).map((x) => fold(x!));
    const style = q.style && refStyles.some((rs) => rs.includes(fold(q.style!)) || fold(q.style!).includes(rs)) ? 20 : styleWanted.some((w) => refStyles.some((rs) => rs.includes(w) || w.includes(rs))) ? 10 : 0;
    const line = r.productLineCode === q.productLine ? 10 : 0;
    return { r, theme, smart, style, line, hits, sm };
  };
  const all = references.filter((r) => r.imageStatus === "UPLOADED").map(evaluate).filter((x) => q.crossTheme || x.hits > 0);
  const positives: (ReturnType<typeof evaluate> & { diversity: number; total: number })[] = [];
  const pool = all.filter((x) => x.r.classification === "GOLDEN_REFERENCE" || x.r.classification === "POSITIVE_REFERENCE");
  while (positives.length < limit && pool.length) {
    const usedStyles = new Set(positives.map((p) => fold(p.r.style ?? "")));
    const ranked = pool
      .map((x) => {
        const diversity = usedStyles.has(fold(x.r.style ?? "")) ? 0 : 5;
        return { ...x, diversity, total: x.theme + x.smart + x.style + x.line + diversity };
      })
      .sort((a, b) => b.total - a.total || a.r.title.localeCompare(b.r.title, "vi"));
    const best = ranked[0]!;
    positives.push(best);
    pool.splice(pool.findIndex((x) => x.r.id === best.r.id), 1);
  }
  const negatives = all.filter((x) => x.r.classification === "NEGATIVE_REFERENCE").sort((a, b) => b.theme - a.theme).slice(0, 3).map((x) => ({ ...x, diversity: 0, total: x.theme + x.line }));
  const pick = [...positives, ...negatives];
  const thumbs = await displayThumbUrls(client, pick.map((x) => meta.get(x.r.id)!).filter(Boolean));
  // Product colours: the displayed normalization's palette is measured from product pixels only (outside the mask is
  // ignored); the reference palette may be a whole-photo measurement (sofa, floor, banner) and is used only for flat artwork.
  const normIds = pick.map((x) => meta.get(x.r.id)?.normalizationId).filter((v): v is string => Boolean(v));
  const normPalettes = new Map(
    normIds.length ? ((await client.from("ReferenceNormalization").select("id, palette").in("id", normIds)).data ?? []).map((n) => [n.id, Array.isArray(n.palette) ? (n.palette as { hex: string }[]) : []]) : [],
  );
  const toView = (x: (typeof pick)[number]): MemorySuggestion => {
    const m = meta.get(x.r.id);
    const normalized = thumbs.normalized.has(x.r.id);
    const normPalette = m?.normalizationId ? (normPalettes.get(m.normalizationId) ?? []) : [];
    const productPalette = (normPalette.length ? normPalette : m && m.imageType === "FLAT_ARTWORK" && Array.isArray(m.colorPalette) ? (m.colorPalette as { hex: string }[]) : []).map((c) => c.hex).slice(0, 6);
    return {
      id: x.r.id,
      title: x.r.title,
      classification: x.r.classification,
      style: x.r.style,
      score: x.sm && isCurrentRubric(x.sm.rubricVersion) ? x.sm.total : null,
      learningValue: null,
      reasons: [x.hits ? "Đúng chủ đề" : "Tham khảo chéo chủ đề", ...(x.style ? ["Phong cách phù hợp"] : []), ...(x.line ? ["Cùng dòng sản phẩm"] : [])],
      thumbUrl: thumbs.urls[x.r.id] ?? null,
      normalized,
      imageLabel: normalized ? "Artwork chuẩn hóa" : m?.imageType === "FLAT_ARTWORK" ? "Artwork phẳng gốc" : "Ảnh thương mại gốc",
      palette: productPalette,
      breakdown: { theme: x.theme, smart: x.smart, style: x.style, line: x.line, diversity: x.diversity, total: x.total },
    };
  };
  return { positives: positives.map(toView), negatives: negatives.map(toView) };
}
