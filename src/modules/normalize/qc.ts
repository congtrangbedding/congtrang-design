/**
 * Normalization quality control (pure, client-safe: the live preview and the saved output run the SAME checks).
 *
 * Two groups:
 *  A. OUTPUT GEOMETRY — measured on the produced pixels: canvas ratio, boundary diameters, centre offset, pixels sampled
 *     outside the photo (clipping), transparency, mirroring.
 *  B. INTERNAL DESIGN GEOMETRY — only where real evidence exists: a frontal photo (boundary already circular), or an inner
 *     ring that is concentric in the design (its circularity / centring after correction, and the concentric consistency
 *     of the two rings). A round alpha mask or a 1:1 canvas is NEVER evidence of internal quality.
 *
 * Status: INVALID (any FAIL) > NEEDS_REVIEW (any WARN) > INSUFFICIENT_EVIDENCE (internal geometry unverifiable) > PASS.
 * Thresholds are configuration (QC_THRESHOLDS) and are exercised by synthetic ground-truth fixtures in the tests.
 */
import { CONCENTRIC_RESIDUAL_MAX, axisRatio, type EllipsePlan } from "./ellipse";
import { estimateQuadAspect, orderCorners, planEllipseFor, type Raster, type Region } from "./geometry";

export const QC_THRESHOLDS = {
  /** |w/h − 1| allowed for a round output canvas. */
  roundCanvasTolerance: 0.01,
  /** Product centroid offset from the canvas centre, as a share of the diameter. */
  centerOffsetMax: 0.02,
  /** min / max of the horizontal and vertical product diameters (round outputs). */
  diameterRatioMin: 0.98,
  /** Share of the product area sampled outside the photo: above → INVALID; above warn → NEEDS_REVIEW. */
  outsideInvalid: 0.15,
  outsideWarn: 0.01,
  /** Boundary minor / major ratio from which a photo counts as frontal (no correction needed). */
  frontalAxisRatio: 0.97,
  /** Inner ring after correction: minimum circularity and maximum centre offset (share of the radius). */
  innerCircularityMin: 0.97,
  innerCenterOffsetMax: 0.03,
  /** Concentric-ring consistency (relative gap of the double eigenvalue). */
  concentricResidualMax: CONCENTRIC_RESIDUAL_MAX,
  /** Selected vs estimated quad ratio (rectangles). */
  stretchMax: 0.25,
} as const;

export type QcStatus = "PASS" | "NEEDS_REVIEW" | "INSUFFICIENT_EVIDENCE" | "INVALID";
export const QC_STATUS_LABEL: Record<QcStatus, string> = {
  PASS: "Đạt",
  NEEDS_REVIEW: "Cần xem lại",
  INSUFFICIENT_EVIDENCE: "Chưa đủ bằng chứng",
  INVALID: "Không hợp lệ",
};
export type QcCheck = { key: string; label: string; status: "PASS" | "WARN" | "FAIL"; detail?: string; group?: "OUTPUT" | "INTERNAL" };
export type QcReport = {
  version: "qc-1.0" | "qc-2.0";
  status?: QcStatus;
  checks: QcCheck[];
  warnings: number;
  measurements?: Record<string, number | string | null>;
  limitations?: string[];
  processing?: { version: string; mode?: string; modeUsed?: string; matrix?: number[]; fallbackReason?: string | null };
  userAccepted?: boolean;
};
export const PROCESSING_VERSION = "extractor-2.0";

const EDGE = 0.004;
/** True when the region lies on the image frame (the product may continue beyond the photo). */
function touchesFrame(r: Region): boolean {
  const on = (v: number) => v <= EDGE || v >= 1 - EDGE;
  switch (r.method) {
    case "PERSPECTIVE_QUAD":
      return r.corners.some((c) => on(c.x) || on(c.y));
    case "POLYGON_MASK":
      return r.points.some((c) => on(c.x) || on(c.y));
    case "RECT_CROP":
    case "ELLIPSE_MASK":
      return on(r.rect.x) || on(r.rect.y) || r.rect.x + r.rect.w >= 1 - EDGE || r.rect.y + r.rect.h >= 1 - EDGE;
    case "FLAT_COPY":
    case "ELLIPSE_RECTIFY":
      return false;
  }
}

/** Alpha measurements of an output (product = alpha ≥ 128). */
function alphaStats(r: Raster) {
  let n = 0;
  let sx = 0;
  let sy = 0;
  let minX = r.width;
  let maxX = -1;
  let minY = r.height;
  let maxY = -1;
  let transparent = 0;
  for (let y = 0; y < r.height; y++) {
    for (let x = 0; x < r.width; x++) {
      const a = r.data[(y * r.width + x) * 4 + 3]!;
      if (a < 8) transparent++;
      if (a >= 128) {
        n++;
        sx += x + 0.5;
        sy += y + 0.5;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { opaque: n, cx: n ? sx / n : 0, cy: n ? sy / n : 0, dx: maxX - minX + 1, dy: maxY - minY + 1, transparentShare: transparent / (r.width * r.height) };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Deterministic QC of a derived image; nothing is altered. `source` is the size of the raster the region was applied to
 * (the plan is recomputed from it, so the browser preview and the full-resolution save agree).
 */
export function qualityControl(args: { region: Region | { method: "MANUAL_UPLOAD" }; output: Raster; source: { width: number; height: number }; productShape?: string | null; incomplete?: boolean }): QcReport {
  const { region, output, source } = args;
  const checks: QcCheck[] = [];
  const limitations: string[] = [];
  const measurements: Record<string, number | string | null> = {};
  let insufficient = false;
  const push = (key: string, label: string, ok: boolean | "warn", detail?: string, group: QcCheck["group"] = "OUTPUT") =>
    checks.push({ key, label, status: ok === true ? "PASS" : ok === "warn" ? "WARN" : "FAIL", detail, group });
  const st = alphaStats(output);
  push("decoded", "Giải mã ảnh và kích thước hợp lệ", output.width >= 8 && output.height >= 8, `${output.width}×${output.height}px`);
  const masked = region.method === "ELLIPSE_MASK" || region.method === "POLYGON_MASK" || region.method === "ELLIPSE_RECTIFY";
  const share = st.transparentShare;
  push("alpha", masked ? "Ngoài sản phẩm trong suốt" : "Không có vùng trong suốt ngoài ý muốn", masked ? (share > 0.005 ? true : "warn") : share < 0.01 || region.method === "MANUAL_UPLOAD" || region.method === "FLAT_COPY" ? true : "warn", `${Math.round(share * 1000) / 10}% điểm ảnh trong suốt`);
  push("content", "Có nội dung sản phẩm", st.opaque / (output.width * output.height) >= 0.01);
  if (region.method !== "MANUAL_UPLOAD") {
    push("frame", "Vùng chọn không chạm mép ảnh", touchesFrame(region) ? "warn" : true, touchesFrame(region) ? "Sản phẩm có thể bị cắt mất phần nằm ngoài khung ảnh." : undefined);
  }
  if (region.method === "PERSPECTIVE_QUAD") {
    const q = orderCorners(region.corners.map((c) => ({ x: c.x * source.width, y: c.y * source.height })));
    const est = estimateQuadAspect(q);
    const diff = Math.abs(region.outputAspect - est) / est;
    measurements.outputAspect = r3(region.outputAspect);
    measurements.estimatedAspect = r3(est);
    push("stretch", "Tỉ lệ đầu ra không kéo giãn bất thường", diff <= QC_THRESHOLDS.stretchMax ? true : "warn", `tỉ lệ chọn ${region.outputAspect.toFixed(2)} so với ước tính ${est.toFixed(2)} từ ảnh`);
    push("orientation", "Không xoay / lật gương (góc trên-trái giữ nguyên, thứ tự theo chiều kim đồng hồ)", true);
  }

  let processing: QcReport["processing"] = { version: PROCESSING_VERSION };
  if (region.method === "ELLIPSE_RECTIFY") {
    const plan: EllipsePlan = planEllipseFor(region, source.width, source.height);
    processing = { version: PROCESSING_VERSION, mode: region.mode, modeUsed: plan.modeUsed, matrix: plan.forward.map((v) => Number(v.toPrecision(10))), fallbackReason: plan.fallbackReason };
    const ratio = output.width / output.height;
    const srcRatio = axisRatio(plan.source);
    measurements.canvasRatio = r3(ratio);
    measurements.sourceAxisRatio = r3(srcRatio);
    measurements.mode = plan.modeUsed;
    // A. Output geometry (measured on the pixels).
    const expected = Math.PI * (output.width / plan.outW) * (output.height / plan.outH) * plan.maskEllipse.a * plan.maskEllipse.b;
    const outside = expected > 0 ? Math.max(0, 1 - st.opaque / expected) : 1;
    measurements.outsideShare = r3(outside);
    if (outside > QC_THRESHOLDS.outsideInvalid) push("clip", "Biên sản phẩm nằm trong ảnh", false, `${Math.round(outside * 100)}% vùng sản phẩm nằm ngoài ảnh nguồn: hãy chỉnh lại biên.`);
    else push("clip", "Không bị cắt ngoài ý muốn", outside > QC_THRESHOLDS.outsideWarn ? "warn" : true, `${Math.round(outside * 1000) / 10}% vùng sản phẩm thiếu điểm ảnh (nằm ngoài ảnh nguồn)`);
    push("mirror", "Không lật gương", plan.orientationDet > 0, plan.orientationDet > 0 ? `xoay thêm ${region.rotation}° theo lựa chọn` : "Phép biến đổi đảo chiều ảnh.");
    if (region.shape === "ROUND") {
      push("canvas", "Khung đầu ra vuông 1:1", Math.abs(ratio - 1) <= QC_THRESHOLDS.roundCanvasTolerance, `${output.width}×${output.height}px`);
      const centre = Math.hypot(st.cx - output.width / 2, st.cy - output.height / 2) / Math.max(1, Math.max(st.dx, st.dy));
      const diam = Math.min(st.dx, st.dy) / Math.max(1, Math.max(st.dx, st.dy));
      measurements.centerOffset = r3(centre);
      measurements.diameterRatio = r3(diam);
      const corrected = plan.modeUsed !== "CROP_ONLY";
      if (corrected || srcRatio >= QC_THRESHOLDS.frontalAxisRatio) {
        push("centre", "Sản phẩm nằm giữa khung", centre <= QC_THRESHOLDS.centerOffsetMax ? true : "warn", `lệch tâm ${Math.round(centre * 1000) / 10}% đường kính`);
        push("diameter", "Đường kính ngang / dọc cân bằng (biên ngoài)", diam >= QC_THRESHOLDS.diameterRatioMin ? true : "warn", `tỉ lệ ${diam.toFixed(3)} — chỉ là biên ngoài, không chứng minh chất lượng bên trong`);
      }
      // B. Internal design geometry.
      if (plan.modeUsed === "CROP_ONLY") {
        if (srcRatio >= QC_THRESHOLDS.frontalAxisRatio) push("internal", "Ảnh gần chính diện: giữ nguyên pixel, không cần hiệu chỉnh", true, `tỉ lệ trục biên ${srcRatio.toFixed(3)}`, "INTERNAL");
        else
          push("internal", "Biên dạng ellipse: ảnh chụp nghiêng", "warn", `Tỉ lệ trục biên ${srcRatio.toFixed(3)}: chỉ tách nền sẽ giữ nguyên biến dạng. Hãy chọn hiệu chỉnh affine, hoặc giữ nếu sản phẩm thật là oval.`, "INTERNAL");
      } else {
        if (plan.fallbackReason) {
          push("fallback", "Phương pháp đã dùng", "warn", plan.fallbackReason, "INTERNAL");
          limitations.push(plan.fallbackReason);
        }
        if (plan.innerOut) {
          const circ = axisRatio(plan.innerOut);
          const R = plan.maskEllipse.a;
          const off = Math.hypot(plan.innerOut.cx - plan.outW / 2, plan.innerOut.cy - plan.outH / 2) / Math.max(1, R);
          measurements.innerCircularity = r3(circ);
          measurements.innerCenterOffset = r3(off);
          push("ring", "Vòng họa tiết bên trong tròn sau hiệu chỉnh", circ >= QC_THRESHOLDS.innerCircularityMin ? true : "warn", `độ tròn ${circ.toFixed(3)}`, "INTERNAL");
          push("ringCentre", "Vòng họa tiết đồng tâm với biên", off <= QC_THRESHOLDS.innerCenterOffsetMax ? true : "warn", `lệch ${Math.round(off * 1000) / 10}% bán kính`, "INTERNAL");
          if (plan.modeUsed === "PERSPECTIVE" && plan.concentricResidual !== null) {
            measurements.concentricResidual = r3(plan.concentricResidual);
            push("concentric", "Hai vòng nhất quán với đường tròn đồng tâm thật", plan.concentricResidual <= QC_THRESHOLDS.concentricResidualMax ? true : "warn", `sai lệch ${plan.concentricResidual.toFixed(3)}`, "INTERNAL");
          }
        } else if (srcRatio < QC_THRESHOLDS.frontalAxisRatio) {
          insufficient = true;
          limitations.push("Hiệu chỉnh affine là xấp xỉ: chưa có đặc điểm bên trong (vòng họa tiết đồng tâm) để kiểm chứng chữ, nhân vật và họa tiết. Hãy so sánh bằng mắt hoặc thêm vòng tham chiếu.");
        } else push("internal", "Ảnh gần chính diện: hiệu chỉnh rất nhỏ", true, `tỉ lệ trục biên ${srcRatio.toFixed(3)}`, "INTERNAL");
        if (plan.modeUsed === "PERSPECTIVE")
          limitations.push(
            "Hiệu chỉnh phối cảnh dựa trên giả định hai vòng đồng tâm trong thiết kế thật; không khôi phục chính xác artwork gốc. Hướng xoay của thiết kế không xác định được từ hai vòng: kiểm tra và xoay lại trong Tùy chọn nâng cao nếu cần.",
          );
        else limitations.push("Kết quả là tham chiếu xấp xỉ (AFFINE_APPROXIMATION), không phải file thiết kế gốc.");
      }
    } else {
      push("oval", "Giữ tỷ lệ oval như ảnh chụp (không ép thành hình tròn)", true, `tỉ lệ trục ${srcRatio.toFixed(3)}`, "INTERNAL");
      limitations.push("Tỷ lệ oval là tỷ lệ trong ảnh chụp; ứng dụng không suy ra tỷ lệ hay kích thước thật.");
    }
  }

  const shape = args.productShape;
  if ((shape === "ROUND" || shape === "OVAL") && !["ELLIPSE_MASK", "ELLIPSE_RECTIFY", "MANUAL_UPLOAD", "FLAT_COPY"].includes(region.method)) {
    push("shape", "Hình dạng sản phẩm khớp phương pháp", "warn", "Sản phẩm tròn / oval đang được tách bằng khung chữ nhật hoặc đa giác: không ép thảm tròn thành chữ nhật.");
  } else if ((shape === "RECTANGLE" || shape === "SQUARE") && (region.method === "ELLIPSE_MASK" || region.method === "ELLIPSE_RECTIFY")) {
    push("shape", "Hình dạng sản phẩm khớp phương pháp", "warn", "Sản phẩm chữ nhật đang được tách bằng ellipse: góc thảm sẽ bị mất.");
  } else push("shape", "Hình dạng sản phẩm khớp phương pháp", true);
  if (args.incomplete) {
    push("occlusion", "Sản phẩm hiển thị đầy đủ", "warn", "Bị che một phần: phần bị che KHÔNG được phục dựng. Có thể dùng ảnh gốc hoặc tải ảnh phẳng thay thế.");
    limitations.push("Sản phẩm bị che một phần: không phục dựng chi tiết bị che.");
  }
  const longSide = Math.max(output.width, output.height);
  // Information only (never a production claim): a low resolution does not require a new review.
  push("resolution", "Độ phân giải (chỉ để tham khảo)", true, longSide < 800 ? `Cạnh dài ${longSide}px: chỉ dùng tham khảo, không đủ cho sản xuất.` : `Cạnh dài ${longSide}px: tham chiếu, không phải bản sản xuất.`);

  const fails = checks.some((c) => c.status === "FAIL");
  const warns = checks.filter((c) => c.status !== "PASS").length;
  const status: QcStatus = fails ? "INVALID" : warns ? "NEEDS_REVIEW" : insufficient ? "INSUFFICIENT_EVIDENCE" : "PASS";
  return { version: "qc-2.0", status, checks, warnings: warns + (insufficient ? 1 : 0), measurements, limitations, processing };
}

/** Status of any stored report (qc-1.0 rows: derived from their checks). */
export function qcStatusOf(r: Pick<QcReport, "status" | "checks"> | null | undefined): QcStatus | null {
  if (!r) return null;
  if (r.status) return r.status;
  return r.checks.some((c) => c.status === "FAIL") ? "INVALID" : r.checks.some((c) => c.status === "WARN") ? "NEEDS_REVIEW" : "PASS";
}
