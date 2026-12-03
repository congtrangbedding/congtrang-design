import { Plus } from "lucide-react";
import Link from "next/link";
import { ArtworkPreview } from "@/components/artwork-preview";
import { ScoreBadge } from "@/components/dna/smart-score-card";
import { ClassificationBadge } from "@/components/knowledge-badges";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/loading";
import { SCORE_FILTERS, compareByScore, matchesScoreFilter, type ScoreFilter, type ScoreSort } from "@/modules/dna/smart-score";
import { latestScores } from "@/modules/knowledge/scores";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form-controls";
import { requireMember } from "@/lib/auth";
import {
  CLASSIFICATIONS,
  CLASSIFICATION_LABEL,
  PRODUCT_LINE_CODES,
  type Classification,
  type ProductLineCode,
} from "@/modules/knowledge/constants";
import { displayThumbUrls, listProductLines, listReferences } from "@/modules/knowledge/references";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bộ nhớ HOMIES" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function ReferenceLibraryPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const q = one(sp.q)?.trim() || undefined;
  const dong = one(sp.dong);
  const loai = one(sp.loai);
  const anh = one(sp.anh);
  const productLine = PRODUCT_LINE_CODES.includes(dong as ProductLineCode) ? (dong as ProductLineCode) : undefined;
  const classification = CLASSIFICATIONS.includes(loai as Classification) ? (loai as Classification) : undefined;
  const imageStatus = anh === "cho" ? "AWAITING_UPLOAD" : anh === "co" ? "UPLOADED" : undefined;
  const diemRaw = one(sp.diem);
  const diem = ([...SCORE_FILTERS.map((f) => f.value), "chua"] as string[]).includes(diemRaw ?? "") ? (diemRaw as ScoreFilter) : undefined;
  const sapRaw = one(sp.sap);
  const sap: ScoreSort = sapRaw === "diem" || sapRaw === "hoc" ? sapRaw : "moi";
  const newId = one(sp.moi);
  const showOriginal = one(sp.xem) === "goc";
  const CONF: Record<string, string> = { LOW: "thấp", MEDIUM: "trung bình", HIGH: "cao" };

  const { supabase } = await requireMember();
  const [all, productLines] = await Promise.all([
    listReferences(supabase, { q, productLine, classification, imageStatus }),
    listProductLines(supabase),
  ]);
  const scores = await latestScores(supabase, all);
  // Score filter / sort in app code: complete rankings only in score bands; unscored are never 0/100.
  const references = all
    .map((r) => ({ ...r, score: scores.get(r.id) ?? null }))
    .filter((r) => matchesScoreFilter(r.score, diem))
    .sort((a, b) => compareByScore(sap, a, b));
  const { urls: thumbs, normalized, meta } = await displayThumbUrls(supabase, references, { preferOriginal: showOriginal });
  const keepParams = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ q, dong, loai, anh, diem, sap: sap === "moi" ? undefined : sap, ...over })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/bo-nho?${s}` : "/bo-nho";
  };
  const filtered = Boolean(q || productLine || classification || imageStatus || diem);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <form className="flex flex-wrap items-end gap-3" role="search" aria-label="Tìm kiếm tham chiếu">
          <Input name="q" defaultValue={q} placeholder="Tìm theo tên, phong cách, thẻ, bộ sưu tập…" className="w-72" aria-label="Từ khóa" />
          <Select name="dong" defaultValue={productLine ?? ""} className="w-48" aria-label="Dòng sản phẩm">
            <option value="">Tất cả dòng sản phẩm</option>
            {productLines.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nameVi}
              </option>
            ))}
          </Select>
          <Select name="loai" defaultValue={classification ?? ""} className="w-48" aria-label="Phân loại">
            <option value="">Tất cả phân loại</option>
            {CLASSIFICATIONS.map((c) => (
              <option key={c} value={c}>
                {CLASSIFICATION_LABEL[c]}
              </option>
            ))}
          </Select>
          <Select name="diem" defaultValue={diem ?? ""} className="w-40" aria-label="Smart Score">
            <option value="">Mọi điểm</option>
            {SCORE_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
            <option value="chua">Chưa chấm điểm</option>
          </Select>
          <Select name="sap" defaultValue={sap} className="w-48" aria-label="Sắp xếp">
            <option value="moi">Mới nhất</option>
            <option value="diem">Điểm cao nhất (đủ dữ liệu)</option>
            <option value="hoc">Giá trị học hỏi cao nhất</option>
          </Select>
          <Select name="anh" defaultValue={anh ?? ""} className="w-44" aria-label="Trạng thái ảnh">
            <option value="">Mọi trạng thái ảnh</option>
            <option value="co">Đã có ảnh gốc</option>
            <option value="cho">Chờ tải ảnh gốc</option>
          </Select>
          <button type="submit" className={buttonVariants({ variant: "secondary" })}>
            Lọc
          </button>
          {filtered ? (
            <Link href="/bo-nho" className={buttonVariants({ variant: "ghost" })}>
              Xóa lọc
            </Link>
          ) : null}
        </form>
        <div className="flex gap-2">
          <Link href="/bo-nho/phan-tich-dna" className={buttonVariants({ variant: "outline" })}>
            Phân tích DNA nhiều ảnh
          </Link>
          <Link href="/bo-nho/moi" className={buttonVariants()}>
            <Plus className="size-4" aria-hidden /> Thêm tham chiếu
          </Link>
        </div>
      </div>

      {newId && references.some((r) => r.id === newId) ? (
        <Alert variant="success" className="mb-4" data-testid="saved-notice">
          Đã lưu tham chiếu mới (được làm nổi bật bên dưới).
          {one(sp.dna) === "chua-luu" ? " Một số trường DNA chưa được ghi nhận: mở tham chiếu để áp dụng lại." : ""}
          {one(sp.chuanhoa) === "loi" ? " Chưa tạo được ảnh chuẩn hóa từ vùng đã chọn: mở tham chiếu để chọn lại vùng (ảnh gốc đã được lưu nguyên vẹn)." : ""}
        </Alert>
      ) : null}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" data-testid="result-count">
          {references.length} tham chiếu
        </p>
        <div className="flex gap-1 text-xs" role="group" aria-label="Ảnh hiển thị trên thẻ">
          <Link href={keepParams({ xem: undefined })} className={buttonVariants({ size: "sm", variant: showOriginal ? "outline" : "default" })} data-testid="toggle-normalized">
            Artwork chuẩn hóa
          </Link>
          <Link href={keepParams({ xem: "goc" })} className={buttonVariants({ size: "sm", variant: showOriginal ? "default" : "outline" })} data-testid="toggle-original">
            Ảnh gốc
          </Link>
        </div>
      </div>

      {references.length === 0 ? (
        <EmptyState
          title={filtered ? "Không có tham chiếu phù hợp với bộ lọc." : "Thư viện chưa có tham chiếu nào."}
          description={filtered ? "Thử bỏ bớt điều kiện lọc." : "Bấm “Thêm tham chiếu” để bắt đầu."}
        />
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" data-testid="reference-grid">
          {references.map((r) => (
            <li key={r.id}>
              <Link href={`/bo-nho/${r.id}`} className="group block" data-testid={r.id === newId ? "new-reference-card" : undefined}>
                <Card className={`overflow-hidden transition-shadow group-hover:shadow-md ${r.id === newId ? "ring-2 ring-primary" : ""}`}>
                  <div className="p-3">
                    <ArtworkPreview src={thumbs[r.id]} title={r.title} imageStatus={r.imageStatus} width={r.width} height={r.height} />
                    <span className="mt-1 flex flex-wrap gap-1 text-[11px]" data-testid="card-labels">
                      {normalized.has(r.id) && !showOriginal ? <span className="text-muted-foreground" data-testid="card-normalized">Artwork chuẩn hóa</span> : null}
                      {r.imageType === "FLAT_ARTWORK" ? <Badge variant="outline">Artwork gốc</Badge> : null}
                      {r.imageType === "COMMERCIAL_PHOTO" || r.imageType === "PRODUCT_MOCKUP" ? <Badge variant="outline">Ảnh thương mại</Badge> : null}
                      {normalized.has(r.id) ? <Badge variant="success">Đã chuẩn hóa</Badge> : r.imageType === "COMMERCIAL_PHOTO" || r.imageType === "PRODUCT_MOCKUP" ? <Badge variant="warning">Chờ chuẩn hóa</Badge> : null}
                      {r.imageStatus === "UPLOADED" && (!r.imageType || r.imageType === "UNKNOWN" || meta.get(r.id)?.reviewStatus === "NEEDS_REVIEW") ? <Badge variant="warning">Cần xác nhận</Badge> : null}
                      {meta.get(r.id)?.variant === "AI_RECONSTRUCTED" ? <Badge variant="warning">Phục dựng AI</Badge> : null}
                    </span>
                  </div>
                  <CardContent className="flex flex-col gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ClassificationBadge value={r.classification} />
                      <span className="text-xs text-muted-foreground">
                        {r.productLine.nameVi}
                        {r.style ? ` · ${r.style}` : ""}
                      </span>
                      {r.id === newId ? <Badge variant="success">Mới lưu</Badge> : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <ScoreBadge total={r.score?.total ?? null} available={r.score ? r.score.available : null} coverage={r.score?.coverage ?? null} rank={r.score?.rank ?? null} />
                      {r.score?.confidence ? <span className="text-[11px] text-muted-foreground">Tin cậy {CONF[r.score.confidence] ?? r.score.confidence}</span> : null}
                      {r.score ? <span className="text-[11px] text-muted-foreground" title="Điểm thương mại là giả thuyết AI từ hình ảnh">Thương mại: chưa xác minh</span> : null}
                      {r.score?.imageStale ? <span className="text-[11px] text-warning">Điểm có thể lỗi thời (ảnh đại diện đã đổi)</span> : null}
                    </div>
                    <h3 className="font-semibold leading-snug">{r.title}</h3>
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>{r.goldenCode ?? r.collection ?? r.style ?? ""}</span>
                      <span>{r.evaluationCount} đánh giá</span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
