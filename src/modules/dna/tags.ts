// HOMIES Smart Tag Engine: controlled vocabulary + normalization (pure; safe to import from client components).
// Source of the initial vocabulary: the founder's V1.0.1 brief (docs/HOMIES_TAG_STANDARD.md). Extra entries and
// synonyms are configurable in Cài đặt → Phân tích DNA (ApplicationSetting "dnaSettings").

export const TAG_CATEGORIES = [
  "THEME",
  "SEASON",
  "CHARACTER",
  "MOTIF",
  "COLOR",
  "STYLE",
  "PRODUCT",
  "CHARACTERISTIC",
  "PERSONALIZATION",
  "RATIO",
] as const;
export type TagCategory = (typeof TAG_CATEGORIES)[number];

export const TAG_CATEGORY_LABEL: Record<TagCategory, string> = {
  THEME: "Chủ đề",
  SEASON: "Mùa / dịp",
  CHARACTER: "Nhân vật",
  MOTIF: "Hoạ tiết trang trí",
  COLOR: "Màu sắc",
  STYLE: "Phong cách",
  PRODUCT: "Loại sản phẩm",
  CHARACTERISTIC: "Đặc điểm thiết kế",
  PERSONALIZATION: "Cá nhân hoá",
  RATIO: "Tỉ lệ khung hình",
};

export type VocabularyEntry = { tag: string; category: TagCategory };
export type Synonym = { from: string; to: string };
export type Vocabulary = { entries: VocabularyEntry[]; synonyms: Synonym[] };

const seed = (category: TagCategory, tags: string[]): VocabularyEntry[] => tags.map((tag) => ({ tag, category }));

export const BASE_VOCABULARY: Vocabulary = {
  entries: [
    ...seed("THEME", ["tết 2027", "tết đinh mùi", "tết việt nam", "tài lộc", "đoàn viên", "gia đình", "trẻ em", "quà tặng", "tân gia"]),
    ...seed("CHARACTER", ["linh vật dê", "gấu", "thỏ", "mèo"]),
    ...seed("MOTIF", ["hoa mai", "hoa đào", "bánh chưng", "lì xì", "đèn lồng", "cầu vồng", "cây lá"]),
    ...seed("STYLE", ["kawaii", "chibi", "japandi", "signature", "oriental art deco", "scandinavian", "botanical", "pastel", "việt hóa", "tối giản"]),
    ...seed("COLOR", ["đỏ ấm", "đỏ ruby", "vàng mai", "vàng kim", "xanh cổ vịt", "kem ngà", "xanh sage"]),
    ...seed("PRODUCT", ["thảm tết", "thảm bếp", "thảm cửa", "thảm phòng ngủ", "thảm khu vui chơi", "thảm đơn", "combo 2 thảm", "combo 3 thảm"]),
    ...seed("CHARACTERISTIC", ["chữ nghệ thuật", "nhân vật đáng yêu", "màu sắc nổi bật", "bố cục đồng bộ", "bố cục tinh tế"]),
    ...seed("PERSONALIZATION", ["cá nhân hóa", "tên bé", "tên gia đình"]),
    ...seed("RATIO", ["3:2", "3:1", "1:1"]),
  ],
  synonyms: [
    { from: "con dê", to: "linh vật dê" },
    { from: "chú dê", to: "linh vật dê" },
  ],
};

export const MAX_TAG_LENGTH = 40;
export const MAX_SUGGESTED_TAGS = 15;
/** Combo membership cannot be seen in one image; physical size cannot be derived from pixels. */
const COMBO_TAGS = new Set(["combo 2 thảm", "combo 3 thảm"]);
const DIMENSION_PATTERN = /\d+\s*(x|×|\*)\s*\d+|\d+\s*(cm|mm|m)\b|\bm2\b|m²/iu;

/** NFC, lowercase (Vietnamese diacritics kept), trimmed, single spaces, no leading '#'. */
export function normalizeTag(raw: string): string {
  return raw
    .normalize("NFC")
    .toLocaleLowerCase("vi")
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/gu, " ")
    .trim();
}

export function mergeVocabulary(extra: Partial<Vocabulary> | undefined): Vocabulary {
  const entries = new Map<string, VocabularyEntry>();
  for (const e of [...BASE_VOCABULARY.entries, ...(extra?.entries ?? [])]) {
    const tag = normalizeTag(e.tag);
    if (tag && !entries.has(tag)) entries.set(tag, { tag, category: e.category });
  }
  const synonyms = new Map<string, string>();
  for (const s of [...BASE_VOCABULARY.synonyms, ...(extra?.synonyms ?? [])]) {
    const from = normalizeTag(s.from);
    const to = normalizeTag(s.to);
    if (from && to && from !== to) synonyms.set(from, to);
  }
  return { entries: [...entries.values()], synonyms: [...synonyms].map(([from, to]) => ({ from, to })) };
}

/** Normalizes a user-entered list: NFC / case / whitespace / duplicates. User wording is otherwise kept as typed. */
export function normalizeTagList(tags: string[]): string[] {
  const out: string[] = [];
  for (const t of tags) {
    const n = normalizeTag(t);
    if (n && n.length <= MAX_TAG_LENGTH && !out.includes(n)) out.push(n);
  }
  return out;
}

/** Normalizes a free-text list (styles, motifs) without dropping long items: length is validated, never truncated. */
export function normalizeList(items: string[]): string[] {
  const out: string[] = [];
  for (const t of items) {
    const n = normalizeTag(t);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

export function categoryOf(tag: string, vocab: Vocabulary): TagCategory | null {
  const n = normalizeTag(tag);
  return vocab.entries.find((e) => e.tag === n)?.category ?? null;
}

export type SuggestedTag = { tag: string; category: TagCategory | null; known: boolean; source: "AI" | "MEASURED" };
export type TagSuggestionResult = { tags: SuggestedTag[]; dropped: { tag: string; reason: string }[] };

/**
 * Post-processes AI tag suggestions: normalize, map known synonyms, de-duplicate, drop combo / dimension / ratio tags
 * the image cannot support, keep at most one product type and three styles, cap at 15 (never padded). Unknown tags
 * are kept as suggestions (known=false).
 *
 * V1.2: the measured PHOTO ratio is never added as a tag: a photograph's frame (e.g. 800 × 800) says nothing about
 * the product's shape or production ratio. Ratio tags are only chosen by the user. `_measuredRatio` is kept for
 * signature compatibility.
 */
export function suggestTags(aiTags: string[], vocab: Vocabulary, _measuredRatio: string | null): TagSuggestionResult {
  const synonyms = new Map(vocab.synonyms.map((s) => [s.from, s.to]));
  const dropped: { tag: string; reason: string }[] = [];
  const out: SuggestedTag[] = [];
  let products = 0;
  let styles = 0;
  for (const raw of aiTags) {
    let tag = normalizeTag(raw);
    if (!tag) continue;
    tag = synonyms.get(tag) ?? tag;
    if (tag.length > MAX_TAG_LENGTH) {
      dropped.push({ tag, reason: "Quá dài" });
      continue;
    }
    if (out.some((t) => t.tag === tag)) continue;
    const category = categoryOf(tag, vocab);
    if (COMBO_TAGS.has(tag)) {
      dropped.push({ tag, reason: "Không suy ra combo từ một ảnh" });
      continue;
    }
    if (category === "RATIO" || /^\d+\s*:\s*\d+$/.test(tag)) {
      dropped.push({ tag, reason: "Tỉ lệ khung ảnh chụp không phải tỉ lệ sản phẩm: chỉ bạn chọn tỉ lệ" });
      continue;
    }
    if (DIMENSION_PATTERN.test(tag)) {
      dropped.push({ tag, reason: "Không suy ra kích thước vật lý từ điểm ảnh" });
      continue;
    }
    if (category === "PRODUCT" && ++products > 1) {
      dropped.push({ tag, reason: "Chỉ giữ một loại sản phẩm" });
      continue;
    }
    if (category === "STYLE" && ++styles > 3) {
      dropped.push({ tag, reason: "Tối đa ba phong cách" });
      continue;
    }
    out.push({ tag, category, known: category !== null, source: "AI" });
  }
  const capped = out.slice(0, MAX_SUGGESTED_TAGS);
  for (const t of out.slice(capped.length)) dropped.push({ tag: t.tag, reason: "Vượt số thẻ tối đa" });
  return { tags: capped, dropped };
}

/** Searches the vocabulary (accent-sensitive substring; also matches without diacritics). */
export function searchVocabulary(vocab: Vocabulary, query: string, category?: TagCategory | ""): VocabularyEntry[] {
  const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
  const q = normalizeTag(query);
  return vocab.entries.filter((e) => (!category || e.category === category) && (!q || e.tag.includes(q) || fold(e.tag).includes(fold(q))));
}
