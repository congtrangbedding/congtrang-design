import { ArrowLeft, Download, Plus } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArtworkPreview } from "@/components/artwork-preview";
import { ClassificationBadge, RuleStatusBadge, Score, ValidationBadge } from "@/components/knowledge-badges";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMaxUploadBytes } from "@/lib/config";
import { hasRole, requireMember } from "@/lib/auth";
import { formatBytes, formatDateTime } from "@/lib/utils";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { listAnalyses } from "@/modules/dna/analyze";
import type { PaletteColor } from "@/modules/dna/image-dna";
import { getDnaSettings } from "@/modules/dna/settings";
import { providerStatuses, toDnaView } from "@/modules/dna/view";
import { CONFIDENCE_LABEL } from "@/modules/knowledge/constants";
import { getReference, imageUrlsFor, listProductLines, originalDownloadUrl } from "@/modules/knowledge/references";
import { createEvaluationAction, updateReferenceAction, uploadOriginalAction } from "../actions";
import { EvaluationForm } from "../evaluation-form";
import { ReferenceForm } from "../reference-form";
import { UploadOriginalForm } from "../upload-original-form";
import { DnaSection } from "./dna-section";
import { ImageViews, NormalizationHistory, type NormalizationItem } from "@/components/normalize/image-views";
import { NormalizeWorkbench, type ImageProfile } from "@/components/normalize/normalize-workbench";
import { palettePercents } from "@/modules/dna/palette";
import { listNormalizations, normalizationUrls } from "@/modules/normalize/normalize";

export const dynamic = "force-dynamic";
// Server actions on this page may wait for one AI provider call (≤ 240 s, see PROVIDER_TIMEOUT_CAP_SECONDS).
// Vercel Hobby with Fluid Compute allows up to 300 s; the literal is required by Next.js segment config.
export const maxDuration = 300;

function SignalList({ title, items, tone }: { title: string; items: string[]; tone: "success" | "destructive" }) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium text-muted-foreground">{title}</div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((s) => (
          <Badge key={s} variant={tone}>
            {s}
          </Badge>
        ))}
      </div>
    </div>
  );
}

export default async function ReferenceDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ dna?: string; chuanhoa?: string }> }) {
  const { id } = await params;
  const { dna: dnaFlag, chuanhoa: normFlag } = await searchParams;
  const member = await requireMember();
  const { supabase } = member;
  const [ref, productLines, aiSettings, dnaSettings, analyses, normalizations] = await Promise.all([
    getReference(supabase, id),
    listProductLines(supabase),
    getAiSettings(supabase),
    getDnaSettings(supabase),
    listAnalyses(supabase, id),
    listNormalizations(supabase, id),
  ]);
  if (!ref || !ref.productLine) notFound();
  const palette = (ref.colorPalette as PaletteColor[] | null) ?? null;
  const [previews, downloadUrl, normPreviews, normThumbs] = await Promise.all([
    imageUrlsFor(supabase, [ref], "preview"),
    originalDownloadUrl(supabase, ref),
    normalizationUrls(supabase, normalizations, "preview"),
    normalizationUrls(supabase, normalizations, "thumb"),
  ]);
  const displayed = normalizations.find((n) => n.id === ref.normalizationId && n.status === "PROCESSED") ?? null;
  const normalizationItems: NormalizationItem[] = normalizations.map((n) => ({
    id: n.id,
    method: n.method,
    variant: n.variant,
    productShape: n.productShape,
    reviewStatus: n.reviewStatus === "NEEDS_REVIEW" ? "NEEDS_REVIEW" : "CONFIRMED",
    incomplete: n.incomplete,
    qc: (n.qcReport as { checks?: NormalizationItem["qc"] } | null)?.checks ?? null,
    status: n.status as NormalizationItem["status"],
    createdAt: n.createdAt,
    width: n.width,
    height: n.height,
    thumbUrl: normThumbs[n.id] ?? null,
    palette: (n.palette as { hex: string; proportion: number }[] | null) ?? [],
    displayed: n.id === ref.normalizationId,
  }));
  const paletteShares = palette ? palettePercents(palette) : [];

  const founder = ref.evaluations.filter((e) => e.evaluatorType === "FOUNDER");
  const ai = ref.evaluations.filter((e) => e.evaluatorType === "AI_HISTORICAL");
  const maxUploadMb = Math.round(getMaxUploadBytes() / 1048576);

  return (
    <>
      <Link href="/bo-nho" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Thư viện tham chiếu
      </Link>

      {dnaFlag === "chua-luu" ? (
        <Alert variant="warning" className="mb-4">
          Tham chiếu đã được lưu, nhưng phần xác nhận DNA chưa ghi được. Kết quả phân tích vẫn nằm trong lịch sử bên dưới: hãy áp dụng lại các trường cần thiết.
        </Alert>
      ) : null}
      {normFlag === "loi" ? (
        <Alert variant="warning" className="mb-4">
          Tham chiếu và ảnh gốc đã được lưu, nhưng chưa tạo được ảnh chuẩn hóa từ vùng đã chọn. Hãy chọn lại vùng ở mục “Chuẩn hóa ảnh sản phẩm”.
        </Alert>
      ) : null}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-semibold" data-testid="reference-title">
          {ref.title}
        </h2>
        <ClassificationBadge value={ref.classification} />
        {ref.goldenCode ? (
          <Badge variant="gold" data-testid="golden-code">
            {ref.goldenCode}
          </Badge>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card>
          <CardContent className="p-4">
            {displayed && normPreviews[displayed.id] ? (
              <ImageViews title={ref.title} originalUrl={previews[ref.id] ?? null} normalizedUrl={normPreviews[displayed.id] ?? null} />
            ) : (
              <ArtworkPreview src={previews[ref.id]} title={ref.title} imageStatus={ref.imageStatus} width={ref.width} height={ref.height} size="large" />
            )}
            {ref.imageStatus === "UPLOADED" ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  Ảnh gốc: {ref.width}×{ref.height}px · {formatBytes(ref.fileSizeBytes ?? 0)} · {ref.mimeType}
                  {ref.uploadedAt ? ` · tải lên ${formatDateTime(ref.uploadedAt)}` : ""}
                </span>
                {downloadUrl ? (<a href={downloadUrl} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  <Download className="size-3.5" aria-hidden /> Tải ảnh gốc
                </a>) : null}
              </div>
            ) : (
              <div className="mt-4">
                <Alert variant="warning" className="mb-4">
                  Chưa có ảnh gốc. Hãy tải lên file gốc thật — hệ thống không tạo ảnh thay thế.
                </Alert>
                <UploadOriginalForm action={uploadOriginalAction.bind(null, ref.id)} maxUploadMb={maxUploadMb} />
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Thông tin</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Dòng sản phẩm</dt>
                <dd>
                  {ref.productLine.nameVi} <span className="text-muted-foreground">({ref.productLine.code})</span>
                </dd>
                <dt className="text-muted-foreground">Phong cách</dt>
                <dd>{ref.style ?? "—"}</dd>
                <dt className="text-muted-foreground">Bộ sưu tập</dt>
                <dd>{ref.collection ?? "—"}</dd>
                <dt className="text-muted-foreground">Thẻ</dt>
                <dd className="flex flex-wrap gap-1">
                  {ref.tags?.length ? ref.tags.map((t) => <Badge key={t}>{t}</Badge>) : "—"}
                </dd>
                {ref.mainSubject ? (
                  <>
                    <dt className="text-muted-foreground">Chủ thể chính</dt>
                    <dd>{ref.mainSubject}</dd>
                  </>
                ) : null}
                {ref.secondaryStyles.length ? (
                  <>
                    <dt className="text-muted-foreground">Phong cách phụ</dt>
                    <dd>{ref.secondaryStyles.join(", ")}</dd>
                  </>
                ) : null}
                {ref.decorativeMotifs.length ? (
                  <>
                    <dt className="text-muted-foreground">Hoạ tiết</dt>
                    <dd>{ref.decorativeMotifs.join(", ")}</dd>
                  </>
                ) : null}
                {palette?.length ? (
                  <>
                    <dt className="text-muted-foreground">Bảng màu (đo)</dt>
                    <dd className="flex flex-wrap items-center gap-1" data-testid="reference-palette">
                      {palette.map((c, i) => (
                        <span key={c.hex} className="inline-block size-4 rounded border border-border" style={{ background: c.hex }} title={`${c.hex} ${paletteShares[i]}%`} />
                      ))}
                    </dd>
                  </>
                ) : null}
                <dt className="text-muted-foreground">Xác minh bán hàng</dt>
                <dd>
                  <ValidationBadge value={ref.salesValidation} />
                </dd>
                <dt className="text-muted-foreground">Độc quyền pháp lý</dt>
                <dd>
                  <ValidationBadge value={ref.legalExclusivity} />
                </dd>
                <dt className="text-muted-foreground">Kiểm tra in ấn</dt>
                <dd>
                  <ValidationBadge value={ref.technicalPrintStatus} />
                </dd>
              </dl>
              {ref.notes ? <p className="mt-4 whitespace-pre-line text-sm text-muted-foreground">{ref.notes}</p> : null}
            </CardContent>
          </Card>

          <details className="group rounded-[var(--radius-card)] border border-border bg-card">
            <summary className="cursor-pointer px-5 py-4 text-sm font-semibold">Chỉnh sửa thông tin / phân loại</summary>
            <div className="px-5 pb-5">
              <ReferenceForm
                action={updateReferenceAction.bind(null, ref.id)}
                productLines={productLines}
                withFile={false}
                submitLabel="Cập nhật"
                maxUploadMb={maxUploadMb}
                values={{
                  title: ref.title,
                  productLineCode: ref.productLine.code,
                  classification: ref.classification,
                  style: ref.style ?? "",
                  tags: (ref.tags ?? []).join(", "),
                  collection: ref.collection ?? "",
                  notes: ref.notes ?? "",
                }}
              />
            </div>
          </details>
        </div>
      </div>

      {ref.imageStatus === "UPLOADED" ? (
        <Card className="mt-6" data-testid="normalize-section">
          <CardHeader>
            <CardTitle>Chuẩn hóa ảnh sản phẩm (tách nền / làm phẳng)</CardTitle>
            <CardDescription>
              Xử lý ảnh xác định, không dùng AI tạo lại ảnh. Chọn vùng sản phẩm (có thể nhờ AI đề xuất rồi chỉnh), xem trước, xác nhận. Ảnh gốc luôn được giữ nguyên; mỗi lần xử
              lý là một bản mới trong lịch sử.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <NormalizeWorkbench
              referenceId={ref.id}
              imageUrl={previews[ref.id] ?? null}
              imageWidth={ref.width ?? 1}
              imageHeight={ref.height ?? 1}
              providers={providerStatuses(aiSettings)}
              canWrite={hasRole(member, ["FOUNDER", "EDITOR"])}
              profile={{ imageType: (ref.imageType as ImageProfile["imageType"]) ?? null, productShape: (ref.productShape as ImageProfile["productShape"]) ?? null, source: ref.profileSource, confidence: ref.profileConfidence }}
            />
            <div>
              <h3 className="mb-2 text-sm font-semibold">Lịch sử chuẩn hóa</h3>
              <NormalizationHistory referenceId={ref.id} items={normalizationItems} canWrite={hasRole(member, ["FOUNDER", "EDITOR"])} />
            </div>
          </CardContent>
        </Card>
      ) : null}

      <DnaSection
        referenceId={ref.id}
        hasImage={ref.imageStatus === "UPLOADED"}
        canWrite={hasRole(member, ["FOUNDER", "EDITOR"])}
        providers={providerStatuses(aiSettings)}
        defaultProvider={dnaSettings.defaultProvider}
        defaultAnalysisMode={dnaSettings.defaultAnalysisMode}
        analyses={analyses.map((a) => toDnaView(a, false))}
        current={{
          title: ref.title,
          productLineCode: ref.productLine.code,
          style: ref.style ?? "",
          secondaryStyles: ref.secondaryStyles,
          tags: ref.tags ?? [],
          collection: ref.collection ?? "",
          notes: ref.notes ?? "",
          mainSubject: ref.mainSubject ?? "",
          decorativeMotifs: ref.decorativeMotifs,
          colorPalette: palette,
        }}
      />

      <section className="mt-10" aria-labelledby="founder-evals">
        <div className="mb-4 flex items-end justify-between">
          <h2 id="founder-evals" className="text-lg font-semibold">
            Đánh giá của nhà sáng lập
          </h2>
          <span className="text-xs text-muted-foreground">Lịch sử được bảo toàn · mới nhất ở trên</span>
        </div>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Thêm đánh giá mới</CardTitle>
            <CardDescription>Mỗi lần đánh giá tạo một bản ghi mới; các đánh giá trước không bị thay đổi.</CardDescription>
          </CardHeader>
          <CardContent>
            <EvaluationForm action={createEvaluationAction.bind(null, ref.id)} />
          </CardContent>
        </Card>

        {founder.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có đánh giá nào.</p>
        ) : (
          <ol className="flex flex-col gap-4" data-testid="founder-evaluations">
            {founder.map((e) => (
              <li key={e.id}>
                <Card>
                  <CardContent className="flex flex-col gap-4 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{e.code}</Badge>
                        <span className="text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</span>
                      </div>
                      <Link
                        href={`/bo-nho/quy-tac/moi?danhgia=${e.id}&dong=${ref.productLine.code}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        <Plus className="size-3.5" aria-hidden /> Tạo quy tắc từ đánh giá này
                      </Link>
                    </div>
                    <div className="flex flex-wrap gap-8">
                      <Score label="Thẩm mỹ" value={e.aestheticScore} />
                      <Score label="Thương mại" value={e.commercialScore} />
                      <div className="flex flex-col">
                        <span className="text-xs text-muted-foreground">Độ tự tin</span>
                        <span className="text-sm font-medium">{e.confidence ? CONFIDENCE_LABEL[e.confidence] : "—"}</span>
                      </div>
                    </div>
                    {e.comment ? (
                      <blockquote className="border-l-2 border-primary/40 pl-3 text-sm italic whitespace-pre-line" data-testid="expert-comment">
                        {e.comment}
                      </blockquote>
                    ) : null}
                    <SignalList title="Tín hiệu tích cực" items={e.positiveSignals ?? []} tone="success" />
                    <SignalList title="Tín hiệu tiêu cực" items={e.negativeSignals ?? []} tone="destructive" />
                    {e.rules.length ? (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-muted-foreground">Quy tắc liên kết:</span>
                        {e.rules.map((r) => (
                          <Link key={r.ruleCode} href={`/bo-nho/quy-tac/${r.ruleCode}`} className="inline-flex items-center gap-1 hover:underline">
                            {r.ruleCode} <RuleStatusBadge value={r.status} />
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        )}
      </section>

      {ai.length > 0 ? (
        <section className="mt-10" aria-labelledby="ai-evals">
          <h2 id="ai-evals" className="mb-1 text-lg font-semibold">
            Đánh giá AI (lịch sử)
          </h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Lưu độc lập với đánh giá của nhà sáng lập. Ứng dụng không tạo đánh giá AI trong Giai đoạn 01.
          </p>
          <div className="flex flex-col gap-4" data-testid="ai-evaluations">
            {ai.map((e) => (
              <Card key={e.id}>
                <CardContent className="flex flex-col gap-3 p-5">
                  <div className="flex flex-wrap gap-8">
                    <Score label="AI thẩm mỹ / sáng tạo" value={e.aestheticScore} />
                    <Score label="AI thương mại" value={e.commercialScore} />
                    <Score label="AI tổng" value={e.overallScore} />
                  </div>
                  {e.comment ? <p className="text-xs text-muted-foreground">{e.comment}</p> : null}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
