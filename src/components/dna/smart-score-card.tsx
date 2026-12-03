import { Badge } from "@/components/ui/badge";
import { RECOMMENDED_ACTION_LABEL } from "@/modules/dna/lean";
import type { StoredLeanResult } from "@/modules/dna/analyze";
import { SMART_RUBRIC_VERSION, isCurrentRubric, type SmartRank } from "@/modules/dna/smart-score";

const RANK_VARIANT: Record<SmartRank, "gold" | "success" | "outline" | "warning"> = { S: "gold", A: "success", B: "outline", C: "warning", D: "warning" };
const CONF_LABEL: Record<string, string> = { LOW: "Thấp", MEDIUM: "Trung bình", HIGH: "Cao" };

/** Compact score badge for library cards. Unscored references never show 0/100. */
export function ScoreBadge({ total, available, coverage, rank, rubricVersion }: { total: number | null; available: number | null; coverage: number | null; rank: string | null; rubricVersion?: string | null }) {
  if (total === null && available === null) return <span className="text-xs text-muted-foreground" data-testid="card-score">Chưa chấm điểm</span>;
  // An older rubric is shown as history, never as a V3.0 score (no direct comparison between versions).
  if (rubricVersion && !isCurrentRubric(rubricVersion))
    return (
      <span className="text-xs text-muted-foreground" data-testid="card-score" title={`Điểm theo rubric ${rubricVersion}, không so sánh trực tiếp với ${SMART_RUBRIC_VERSION}. Chạy LEAN lại nếu cần điểm V3.0.`}>
        Chưa chấm điểm V3.0 · điểm cũ {total ?? available}/100 ({rubricVersion})
      </span>
    );
  if (total === null)
    return (
      <span className="text-xs text-warning" data-testid="card-score" title="Một số tiêu chí chưa được chấm: không xếp hạng chính thức.">
        Một phần: {available} điểm · phủ {Math.round((coverage ?? 0) * 100)}%
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 text-xs" data-testid="card-score">
      <span className="font-semibold">{total}/100</span>
      {rank ? <Badge variant={RANK_VARIANT[rank as SmartRank] ?? "outline"}>Hạng {rank}</Badge> : null}
    </span>
  );
}

/**
 * HOMIES Smart Score (reference scoring): total out of 100, rank only when complete, five criterion bars with one
 * reason each, confidence, strengths / weaknesses, learning value, recommendation and the commercial verification
 * status. A high score is never presented as a sales guarantee.
 */
export function SmartScoreCard({ result, provider, model }: { result: StoredLeanResult; provider?: string; model?: string | null }) {
  const { smart, lean } = result;
  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-card)] border border-border bg-card p-4" data-testid="smart-score">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs text-muted-foreground">
            HOMIES Smart Score ({smart.rubricVersion}){!isCurrentRubric(smart.rubricVersion) ? ` · rubric cũ, không so sánh trực tiếp với ${SMART_RUBRIC_VERSION}` : " · Core Rules V3.0"}
          </p>
          {smart.complete ? (
            <p className="text-3xl font-semibold tracking-tight" data-testid="smart-total">
              {smart.total}
              <span className="text-base font-normal text-muted-foreground">/100</span>
            </p>
          ) : (
            <p className="text-lg font-semibold text-warning" data-testid="smart-total">
              Kết quả một phần: {smart.available}/{smart.availableWeight} điểm (phủ {Math.round(smart.coverage * 100)}%)
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {smart.rank ? (
            <Badge variant={RANK_VARIANT[smart.rank]} data-testid="smart-rank">
              Hạng {smart.rank}
            </Badge>
          ) : (
            <Badge variant="outline" data-testid="smart-rank">
              Chưa xếp hạng
            </Badge>
          )}
          <Badge variant="outline">Độ tin cậy: {CONF_LABEL[lean.confidence] ?? lean.confidence}</Badge>
          {provider ? <Badge variant={provider === "MOCK" ? "warning" : "outline"}>{provider === "MOCK" ? "MOCK — không phải AI thật" : `${provider}${model ? ` · ${model}` : ""}`}</Badge> : null}
        </div>
      </div>
      <p className="text-sm">
        <span className="font-medium">Khuyến nghị:</span> {smart.recommendation} <span className="text-muted-foreground">(AI gợi ý: {RECOMMENDED_ACTION_LABEL[lean.recommendedAction]})</span>
      </p>

      <ul className="flex flex-col gap-3" data-testid="smart-criteria">
        {smart.criteria.map((c) => (
          <li key={c.key} className="flex flex-col gap-1">
            <div className="flex justify-between text-xs">
              <span className="font-medium">
                {c.rule ? `${c.rule} · ` : ""}
                {c.label}
                {c.key === "commercialPotential" ? <span className="ml-1 font-normal text-warning">(giả thuyết AI, không phải doanh số)</span> : null}
              </span>
              <span>{c.score === null ? "chưa chấm" : `${c.score}/${c.max}`}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="meter" aria-label={c.label} aria-valuemin={0} aria-valuemax={c.max} aria-valuenow={c.score ?? undefined}>
              {c.score !== null ? <div className="h-full bg-primary" style={{ width: `${(c.score / c.max) * 100}%` }} /> : null}
            </div>
            {c.reason ? <p className="text-xs text-muted-foreground">{c.reason}</p> : null}
          </li>
        ))}
      </ul>

      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium">Điểm mạnh</p>
          <ul className="list-disc pl-5 text-xs text-muted-foreground">{lean.strengths.length ? lean.strengths.map((s, i) => <li key={i}>{s}</li>) : <li>—</li>}</ul>
        </div>
        <div>
          <p className="text-xs font-medium">Điểm yếu</p>
          <ul className="list-disc pl-5 text-xs text-muted-foreground">{lean.weaknesses.length ? lean.weaknesses.map((s, i) => <li key={i}>{s}</li>) : <li>—</li>}</ul>
        </div>
      </div>
      {lean.learningNotes ? (
        <p className="text-xs">
          <span className="font-medium">Giá trị học hỏi:</span> {lean.learningNotes}
        </p>
      ) : null}
      <div className="rounded-[var(--radius-control)] bg-warning-soft p-2 text-xs" data-testid="commercial-status">
        <span className="font-medium">Xác minh thương mại: chưa xác minh.</span> Tiềm năng thương mại và các giả thuyết dưới đây chỉ là nhận định của AI từ hình ảnh (AI_HYPOTHESIS), không phải dữ liệu bán hàng,
        bestseller, xu hướng hay độc quyền pháp lý. Điểm cao không bảo đảm bán tốt.
        {lean.commercialHypotheses.length ? (
          <ul className="mt-1 list-disc pl-5">
            {lean.commercialHypotheses.map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

/** Compact LEAN DNA (title, line, style, subject, motifs, composition, detected text, tags, limitations). */
export function LeanDetails({ result }: { result: StoredLeanResult }) {
  const l = result.lean;
  const rows: [string, string][] = [
    ["Tên gợi ý", l.suggestedTitle],
    ["Dòng sản phẩm", l.primaryProductLine ?? "—"],
    ["Phong cách chính", l.primaryStyle],
    ["Chủ thể chính", l.mainSubject],
    ["Hoạ tiết phụ", l.supportingMotifs.join(", ")],
    ["Bố cục", l.composition],
    ["Chữ trong ảnh", l.detectedText || "(không có)"],
    ["Thẻ gợi ý", result.tags.map((t) => t.tag).join(", ")],
  ];
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="lean-details">
      <p className="text-xs text-muted-foreground">
        Visual DNA rút gọn (LEAN) · ảnh phân tích: {result.imageSource === "NORMALIZED_PRODUCT" ? "artwork chuẩn hóa" : result.imageSource === "UPLOAD_REGION" ? "vùng sản phẩm đã xác nhận" : "ảnh gốc"}
      </p>
      <dl className="grid grid-cols-[9rem_1fr] gap-x-3 gap-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="text-xs">{v || "—"}</dd>
          </div>
        ))}
      </dl>
      {l.limitations.length ? (
        <ul className="list-disc pl-5 text-xs text-muted-foreground">
          {l.limitations.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
