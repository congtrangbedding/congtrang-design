/**
 * HOMIES Ecommerce Lean Core Rules V3.0 (Phase 05.3). Pure and client-safe.
 *
 * Five rules only. HM-R01–R04 are SOFT rules: they ARE the four Smart Score V3.0 criteria, scored by the AI inside
 * the single LEAN DNA request (no separate rule call). HM-R05 is the HARD rule "Tiêu chuẩn HOMIES": checked
 * deterministically from the existing technical QC and human checks of a HOMIES design (never by AI), and already
 * enforced by the approval gate. HM-R05 applies to HOMIES designs only: external reference images are never
 * required to carry the HOMIES logo. No fixed style or colour is imposed by any rule.
 */
export const CORE_RULES_VERSION = "V3.0";

export type CoreRule = { code: string; name: string; kind: "SOFT_RULE" | "HARD_RULE"; criterion: string | null; appliesTo: string; summary: string };

export const CORE_RULES: CoreRule[] = [
  { code: "HM-R01", name: "Sức hút thị giác", kind: "SOFT_RULE", criterion: "visualImpact", appliesTo: "Tham chiếu và thiết kế", summary: "Ấn tượng đầu tiên, tương phản, sức hút ở ảnh thu nhỏ trên sàn TMĐT." },
  { code: "HM-R02", name: "Chất lượng thẩm mỹ", kind: "SOFT_RULE", criterion: "artisticQuality", appliesTo: "Tham chiếu và thiết kế", summary: "Bố cục, minh hoạ, chữ hoặc ngôn ngữ hình ảnh." },
  { code: "HM-R03", name: "Sáng tạo khác biệt", kind: "SOFT_RULE", criterion: "creativeDifferentiation", appliesTo: "Tham chiếu và thiết kế", summary: "Đặc điểm thị giác riêng, không lặp lại mẫu phổ biến." },
  { code: "HM-R04", name: "Tiềm năng thương mại", kind: "SOFT_RULE", criterion: "commercialPotential", appliesTo: "Tham chiếu và thiết kế", summary: "Giả thuyết từ hình ảnh khi chưa có dữ liệu bán hàng; không đồng nhất với doanh số." },
  { code: "HM-R05", name: "Tiêu chuẩn HOMIES", kind: "HARD_RULE", criterion: null, appliesTo: "Chỉ thiết kế HOMIES (không áp cho ảnh tham chiếu bên ngoài)", summary: "Chữ chính xác từng dấu, chữ ký HOMIES nhỏ, đúng tỉ lệ / hướng, artwork phẳng không mockup, không watermark hay logo lạ." },
];

type QcItem = { key: string; status: string; label?: string; detail?: string };
type Human = { checkKey: string; status: string } | null;
export type StandardItem = { key: string; label: string; status: "PASS" | "FAIL" | "NEEDS_REVIEW"; detail: string };
export type StandardResult = { rule: "HM-R05"; status: "PASS" | "FAIL" | "NEEDS_REVIEW"; items: StandardItem[] };

/**
 * HM-R05 for one HOMIES artwork version, from data that already exists (QC report + human checks). No AI call.
 * FAIL when anything is wrong; NEEDS_REVIEW while a required human confirmation is missing.
 */
export function homiesStandard(qc: QcItem[] | null, human: { exactText: Human; signature: Human; visual: Human }): StandardResult {
  const find = (k: string) => qc?.find((i) => i.key === k) ?? null;
  const items: StandardItem[] = [];
  const fromQc = (key: string, label: string) => {
    const it = find(key);
    const st = it?.status;
    items.push({ key, label, status: st === "PASS" || st === "WARNING" ? "PASS" : st === "FAIL" ? "FAIL" : "NEEDS_REVIEW", detail: it?.detail ?? (qc ? "Chưa kiểm tra." : "Chưa chạy kiểm tra kỹ thuật.") });
  };
  const withHuman = (key: string, label: string, h: Human) => {
    const it = find(key);
    if (it?.status === "FAIL" || h?.status === "FAIL") return items.push({ key, label, status: "FAIL", detail: it?.status === "FAIL" ? (it.detail ?? "Không đạt.") : "Người kiểm tra xác nhận KHÔNG đạt." });
    if (it?.status === "PASS" && (key !== "exact_text" || h?.status === "PASS")) return items.push({ key, label, status: "PASS", detail: it.detail ?? "Đạt." });
    if (h?.status === "PASS") return items.push({ key, label, status: "PASS", detail: "Đã xác nhận bằng mắt." });
    items.push({ key, label, status: "NEEDS_REVIEW", detail: "Cần xác nhận bằng mắt." });
  };
  withHuman("exact_text", "Chữ chính xác từng dấu", human.exactText);
  withHuman("homies_signature", "Chữ ký HOMIES nhỏ, góc dưới phải", human.signature);
  fromQc("aspect_ratio", "Đúng tỉ lệ khung");
  fromQc("orientation", "Đúng hướng ảnh");
  // Flat artwork / no mockup / no watermark or foreign logo: confirmed by the founder's visual check.
  const v = human.visual;
  items.push({ key: "visual", label: "Artwork phẳng, không mockup, không watermark / logo lạ", status: v?.status === "PASS" ? "PASS" : v?.status === "FAIL" ? "FAIL" : "NEEDS_REVIEW", detail: v ? "Theo kiểm tra bằng mắt." : "Cần kiểm tra bằng mắt." });
  const status = items.some((i) => i.status === "FAIL") ? "FAIL" : items.some((i) => i.status === "NEEDS_REVIEW") ? "NEEDS_REVIEW" : "PASS";
  return { rule: "HM-R05", status, items };
}
