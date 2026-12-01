import { z } from "zod";

/** Versioned handover manifest (schema 1.0). Every field comes from database records; nothing is a placeholder. */
export const MATERIALS = { BALI: "nỉ / felt", CUU: "lông / plush", SILICON: "cao su / rubber" } as const;

const sha = z.string().regex(/^[0-9a-f]{64}$/);
export const manifestArtworkSchema = z.object({
  artwork_id: z.string().regex(/^HM-[A-Z]+-\d{4,}$/),
  title: z.string().min(1),
  approved_version_id: z.string().min(1),
  approval_id: z.string().min(1),
  approved_at: z.string().min(1),
  filename: z.string().regex(/^artworks\/HM-[A-Z]+-\d{4,}\.(png|jpg|webp)$/),
  mime_type: z.enum(["image/png", "image/jpeg", "image/webp"]),
  exact_text: z.string(),
  width_cm: z.number().positive(),
  height_cm: z.number().positive(),
  aspect_ratio: z.string().min(3),
  shape: z.string().min(1),
  pixel_width: z.number().int().positive(),
  pixel_height: z.number().int().positive(),
  file_size_bytes: z.number().int().positive(),
  sha256: sha,
  approval_status: z.literal("APPROVED"),
  print_validation_status: z.enum(["DIGITAL_QC_PASSED", "PRINT_SPEC_CHECKED", "PRINT_SAMPLE_PENDING", "PRINT_SAMPLE_APPROVED"]),
});

export const manifestSchema = z
  .object({
    schema_version: z.literal("1.0"),
    brand: z.literal("HOMIES"),
    profile: z.enum(["EXTERNAL", "INTERNAL"]),
    generated_at: z.string().min(1),
    collection_id: z.string().nullable(),
    collection_name: z.string().nullable(),
    product_line: z.enum(["FAMILY", "KIDS", "LIVING_SET", "SEASONAL", "GIFT", "SIGNATURE"]),
    product_type: z.string().min(1),
    expected_artwork_count: z.number().int().positive(),
    approved_artwork_count: z.number().int().positive(),
    collection_identity: z.unknown().nullable(),
    artworks: z.array(manifestArtworkSchema).min(1),
    supported_materials: z.tuple([z.literal("BALI"), z.literal("CUU"), z.literal("SILICON")]),
    material_names: z.object({ BALI: z.string(), CUU: z.string(), SILICON: z.string() }),
    downstream: z.object({ commercial_image_size_px: z.literal("800x800"), note: z.string() }),
  })
  .superRefine((m, ctx) => {
    if (m.approved_artwork_count !== m.artworks.length) ctx.addIssue({ code: "custom", message: "approved_artwork_count khác số artwork" });
    if (m.approved_artwork_count !== m.expected_artwork_count) ctx.addIssue({ code: "custom", message: "Bộ sưu tập chưa đầy đủ" });
    if (new Set(m.artworks.map((a) => a.artwork_id)).size !== m.artworks.length) ctx.addIssue({ code: "custom", message: "artwork_id bị trùng" });
    if (new Set(m.artworks.map((a) => a.approved_version_id)).size !== m.artworks.length) ctx.addIssue({ code: "custom", message: "Một phiên bản được dùng hai lần" });
    if (new Set(m.artworks.map((a) => a.filename)).size !== m.artworks.length) ctx.addIssue({ code: "custom", message: "Tên tệp bị trùng" });
  });
export type Manifest = z.infer<typeof manifestSchema>;
export type ManifestArtwork = z.infer<typeof manifestArtworkSchema>;

export function validateManifest(m: unknown): Manifest {
  const r = manifestSchema.safeParse(m);
  if (!r.success) throw new Error(`Manifest không hợp lệ: ${r.error.issues.slice(0, 4).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  return r.data;
}

/** Checks that every manifest file exists in the package with the same SHA-256. */
export function verifyPackage(m: Manifest, files: { path: string; sha256: string }[]): string[] {
  const byPath = new Map(files.map((f) => [f.path, f.sha256]));
  const problems: string[] = [];
  for (const a of m.artworks) {
    const s = byPath.get(a.filename);
    if (!s) problems.push(`Thiếu tệp ${a.filename}`);
    else if (s !== a.sha256) problems.push(`Checksum không khớp: ${a.filename}`);
  }
  const extra = files.filter((f) => f.path.startsWith("artworks/") && !m.artworks.some((a) => a.filename === f.path));
  for (const f of extra) problems.push(`Tệp thừa: ${f.path}`);
  return problems;
}

export function readmeVi(m: Manifest): string {
  const lines = [
    `# Gói bàn giao HOMIES${m.collection_id ? ` — ${m.collection_id}` : ""}`,
    "",
    `- Dòng sản phẩm: ${m.product_line}`,
    `- Loại: ${m.product_type}${m.collection_name ? ` · Bộ sưu tập: ${m.collection_name}` : ""}`,
    `- Số artwork: ${m.approved_artwork_count}/${m.expected_artwork_count} đã phê duyệt`,
    `- Tạo lúc: ${m.generated_at} · Hồ sơ: ${m.profile === "EXTERNAL" ? "bên ngoài (nhà cung cấp / Combo Image Factory)" : "nội bộ"}`,
    "",
    "## Artwork",
    ...m.artworks.map(
      (a) =>
        `- **${a.artwork_id}** (${a.filename}): «${a.exact_text}» · ${a.width_cm}×${a.height_cm} cm (${a.aspect_ratio}) · ${a.pixel_width}×${a.pixel_height} px · SHA-256 ${a.sha256} · in: ${a.print_validation_status}`,
    ),
    "",
    "## Lưu ý",
    "- Đây là Master Artwork phẳng, không phải mockup. Không áp chất liệu lên artwork gốc.",
    `- Chất liệu dùng ở bước mockup: BALI = ${MATERIALS.BALI}, CUU = ${MATERIALS.CUU}, SILICON = ${MATERIALS.SILICON}.`,
    "- Ảnh thương mại ở bước sau mặc định 800×800 px; kích thước này không áp dụng cho Master Artwork.",
    "- Trạng thái in “PRINT_SAMPLE_APPROVED” mới là đã kiểm tra in thực tế; các trạng thái khác KHÔNG có nghĩa là sẵn sàng in.",
    "- Kiểm tra checksum: `sha256sum artworks/*` phải khớp manifest.json.",
  ];
  return `${lines.join("\n")}\n`;
}
