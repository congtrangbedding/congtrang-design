import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { PaletteColor, TechnicalDna } from "@/modules/dna/image-dna";
import { palettePercents } from "@/modules/dna/palette";
import type { DnaView } from "@/modules/dna/view";

const LEVEL: Record<string, string> = { LOW: "Thấp", MEDIUM: "Trung bình", HIGH: "Cao", NO_TEXT: "Không có chữ" };
const ORIENT: Record<string, string> = { LANDSCAPE: "Ngang", PORTRAIT: "Dọc", SQUARE: "Vuông" };
const DIACRITICS: Record<string, string> = { PRESENT: "Có dấu tiếng Việt", ABSENT: "Không dấu", NO_TEXT: "Không có chữ", UNCERTAIN: "Không chắc chắn" };

function Row({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

const list = (items: string[]) => (items.length ? items.join(" · ") : null);

export function TechnicalFacts({ technical, palette }: { technical: TechnicalDna; palette: PaletteColor[] }) {
  const percents = palettePercents(palette);
  return (
    <div className="flex flex-col gap-3" data-testid="dna-technical">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <Row label="Kích thước">
          {technical.width}×{technical.height}px · {ORIENT[technical.orientation]}
        </Row>
        <Row label="Tỉ lệ">
          {technical.aspectRatio.exact} ({technical.aspectRatio.decimal}){technical.aspectRatio.nearestStandard ? ` ≈ ${technical.aspectRatio.nearestStandard}` : ""}
        </Row>
        <Row label="Tệp">
          {technical.format.toUpperCase()} · {(technical.fileSizeBytes / 1048576).toFixed(2)} MB · giải mã OK
        </Row>
        <Row label="SHA-256">
          <code className="break-all">{technical.sha256}</code>
        </Row>
      </dl>
      {palette.length ? (
        <div>
          <div className="mb-1 text-xs text-muted-foreground">Bảng màu đo từ điểm ảnh thật ({palette.length} màu)</div>
          <div className="flex overflow-hidden rounded-[var(--radius-control)] border border-border" data-testid="dna-palette">
            {palette.map((c, i) => (
              <div key={c.hex} className="h-8" style={{ background: c.hex, width: `${Math.max(c.proportion * 100, 6)}%` }} title={`${c.hex} · ${percents[i]}%`} />
            ))}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
            {palette.map((c, i) => (
              <span key={c.hex}>
                {c.hex} {percents[i]}%
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Full DNA of one analysis: observations vs interpretations vs commercial hypotheses, kept visibly separate. */
export function DnaDetails({ view }: { view: DnaView }) {
  const r = view.result;
  if (!r) return <p className="text-sm text-destructive">Phân tích chưa hoàn tất: {view.incompleteReason}</p>;
  const d = r.dna;
  return (
    <div className="flex flex-col gap-4 text-sm" data-testid="dna-details">
      {view.provider === "MOCK" ? <Badge variant="warning">MOCK: dữ liệu thử nghiệm, không phải phân tích AI thật</Badge> : null}
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Phân loại dòng sản phẩm (gợi ý)</h4>
        <p>
          <strong>{d.primaryProductLine ?? "Không xác định"}</strong>
          {d.alternativeProductLines.length ? ` · thay thế: ${d.alternativeProductLines.join(", ")}` : ""} · độ không chắc chắn: {LEVEL[d.classificationUncertainty]}
        </p>
        <p className="text-xs text-muted-foreground">{d.classificationReason}</p>
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Quan sát (nhìn thấy trong ảnh)</h4>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          <Row label="Chủ thể chính">{d.mainSubject}</Row>
          <Row label="Nhân vật">{[d.characterType, d.characterEmotion].filter(Boolean).join(" · ")}</Row>
          <Row label="Yếu tố phụ">{list(d.supportingElements)}</Row>
          <Row label="Hoạ tiết">{list(d.decorativeElements)}</Row>
          <Row label="Phong cách">{[d.primaryStyle, ...d.secondaryStyles].filter(Boolean).join(" · ")}</Row>
          <Row label="Kỹ thuật">{list(d.artisticTechniques)}</Row>
          <Row label="Bố cục">{[d.composition.type, d.composition.focalPoint && `tiêu điểm: ${d.composition.focalPoint}`].filter(Boolean).join(" · ")}</Row>
          <Row label="Thứ bậc thị giác">{d.composition.visualHierarchy}</Row>
          <Row label="Khoảng trống">{d.composition.negativeSpace}</Row>
          <Row label="Màu">{[d.color.harmony, d.color.contrast && `tương phản: ${d.color.contrast}`, list(d.color.dominantColorNames)].filter(Boolean).join(" · ")}</Row>
        </dl>
        {d.observations.length ? (
          <ul className="mt-2 list-disc pl-5 text-xs">
            {d.observations.map((o, i) => (
              <li key={i}>
                {o.observation} <span className="text-muted-foreground">({o.location})</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Chữ trong ảnh (AI đọc, chưa được xác nhận)</h4>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          <Row label="Chữ phát hiện">{d.detectedText ? <span data-testid="dna-detected-text">“{d.detectedText}”</span> : "Không có / không đọc được"}</Row>
          <Row label="Ngôn ngữ">{[d.typography.language, DIACRITICS[d.typography.vietnameseDiacritics]].filter(Boolean).join(" · ")}</Row>
          <Row label="Kiểu chữ">{[d.typography.style, d.typography.arrangement, d.typography.textColor].filter(Boolean).join(" · ")}</Row>
          <Row label="Dễ đọc / tin cậy">
            {LEVEL[d.typography.readability]} / {LEVEL[d.typography.confidence]}
          </Row>
          <Row label="Chữ ký thương hiệu">{[d.typography.brandText, d.typography.brandPlacement].filter(Boolean).join(" · ")}</Row>
          <Row label="Watermark lạ">{list(d.typography.unexpectedWatermarks)}</Row>
        </dl>
        {d.detectedText && d.typography.confidence !== "HIGH" ? <p className="mt-1 text-xs text-warning">Độ tin cậy đọc chữ chưa cao: cần người kiểm tra lại từng ký tự.</p> : null}
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Diễn giải (không phải quan sát)</h4>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          <Row label="Cảm xúc">{d.emotionalDirection}</Row>
          <Row label="Văn hoá">{list(d.culturalCharacteristics)}</Row>
          <Row label="Điểm mạnh">{list(d.visualStrengths)}</Row>
          <Row label="Điểm yếu">{list(d.visualWeaknesses)}</Row>
        </dl>
      </section>
      <section>
        <h4 className="mb-1 text-xs font-semibold uppercase text-muted-foreground">Commercial DNA: giả thuyết, chưa được kiểm chứng bằng dữ liệu bán hàng</h4>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          <Row label="Ấn tượng đầu">{d.commercial.firstImpression}</Row>
          <Row label="Ảnh nhỏ (thumbnail)">{d.commercial.thumbnailAttractiveness}</Row>
          <Row label="Cảm xúc">{d.commercial.emotionalAppeal}</Row>
          <Row label="Màu sắc">{d.commercial.colorAttractiveness}</Row>
          <Row label="Thị trường Việt Nam">{d.commercial.vietnameseMarketRelevance}</Row>
          <Row label="Thông điệp">{d.commercial.messageReadability}</Row>
          <Row label="Khác biệt">{d.commercial.perceivedDifferentiation}</Row>
          <Row label="Khách hàng phù hợp">{d.commercial.potentialCustomerFit}</Row>
          <Row label="Mùa vụ">{d.commercial.seasonalRelevance}</Row>
          <Row label="Giả thuyết">{list(d.commercialHypotheses)}</Row>
        </dl>
      </section>
      {d.uncertainFields.length || d.limitations.length || r.droppedTags.length ? (
        <section className="text-xs">
          <h4 className="mb-1 font-semibold uppercase text-muted-foreground">Không chắc chắn / giới hạn</h4>
          {d.uncertainFields.length ? <p>Trường chưa chắc: {d.uncertainFields.join(", ")}</p> : null}
          {d.limitations.map((l, i) => (
            <p key={i}>• {l}</p>
          ))}
          {r.droppedTags.length ? <p className="text-muted-foreground">Thẻ bị loại: {r.droppedTags.map((t) => `${t.tag} (${t.reason})`).join("; ")}</p> : null}
        </section>
      ) : null}
    </div>
  );
}
