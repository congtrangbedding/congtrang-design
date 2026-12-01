import { ActionForm } from "@/components/artwork/action-form";
import { CopyButton } from "@/components/copy-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/form-controls";
import { previewStorage } from "@/lib/storage/supabase";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { TYPOGRAPHY_MODE_LABEL } from "@/modules/artwork/constants";
import type { ApprovedContext } from "@/modules/artwork/engine";
import type { StudioWorkspace } from "@/modules/artwork/versions";
import type { StoredBrief } from "@/modules/creative/validate";
import { confirmContextAction } from "../actions";

export async function StepConfirm({ client, ctx, plan, ws, urls }: { client: HomiesClient; ctx: ApprovedContext; plan: Tables<"ArtworkPlan">; ws: StudioWorkspace; urls: Record<string, string> }) {
  const brief = ctx.brief.content as unknown as StoredBrief;
  const planContent = plan.plan as { title?: string; layout?: string; uniqueMessage?: string; keyElements?: string[] };
  const latest = ws.confirmations.find((c) => c.artworkPlanId === plan.id && c.briefId === ctx.brief.id) ?? null;
  const briefRefIds = new Set(brief.referenceIds ?? []);
  const { data: refRows } = await client
    .from("ReferenceArtwork")
    .select("id, title, goldenCode, imageStatus, thumbKey, productLineId, classification")
    .or(`productLineId.eq.${ctx.project.productLineId}${briefRefIds.size ? `,id.in.(${[...briefRefIds].join(",")})` : ""}`)
    .neq("classification", "NEGATIVE_REFERENCE")
    .limit(24);
  const refsList = refRows ?? [];
  const thumbs = await previewStorage(client).signedUrls(refsList.map((r) => r.thumbKey).filter((k): k is string => Boolean(k)), 600);
  const collection = ws.candidates.filter((c) => c.artworkPlanId !== plan.id && !["REJECTED", "ARCHIVED"].includes(c.status) && c.currentVersionId);
  const prevRefs = new Set(latest?.referenceIds ?? []);
  const prevVers = new Set(latest?.referenceVersionIds ?? []);
  const openaiPrompt = ctx.prompts.find((p) => p.artworkPlanId === plan.id && p.target === "OPENAI_IMAGE")?.prompt ?? "";

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
      <Card>
        <CardHeader>
          <CardTitle>Bước 2 — Xác nhận yêu cầu cho {plan.designCode}</CardTitle>
          <CardDescription>Các yêu cầu dưới đây lấy nguyên văn từ brief đã duyệt. Không thay đổi ở đây; muốn đổi, hãy tạo phiên bản brief mới ở Phát triển ý tưởng.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm">
          <div className="rounded-md border-2 border-primary/40 bg-muted p-3" data-testid="exact-text">
            <p className="text-xs text-muted-foreground">Chữ tiếng Việt chính xác</p>
            <p className="text-xl font-semibold">{plan.exactText}</p>
          </div>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Tỉ lệ / kích thước</dt>
              <dd>
                {plan.aspectRatio} · {Number(plan.widthCm)} × {Number(plan.heightCm)} cm · {plan.shape}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Ý tưởng</dt>
              <dd>{brief.conceptTitle}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Câu chuyện thiết kế</dt>
              <dd>{brief.designStory}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Nhân vật / chủ thể chính</dt>
              <dd>{brief.mainSubject}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Phong cách chữ</dt>
              <dd>{brief.typography.style}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Bố cục</dt>
              <dd>
                {brief.composition.layout} · Artwork này: {planContent.title} — {planContent.layout}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Bảng màu</dt>
              <dd className="flex flex-wrap gap-2">
                {brief.colorPalette.map((c) => (
                  <span key={c.hex} className="inline-flex items-center gap-1 text-xs">
                    <span className="size-4 rounded border" style={{ background: c.hex }} aria-hidden /> {c.hex} {c.name}
                  </span>
                ))}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-muted-foreground">Chữ ký thương hiệu</dt>
              <dd>
                HOMIES — {brief.brandSignature.placement} ({brief.brandSignature.sizeNote})
              </dd>
            </div>
          </dl>
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-xs font-medium">Prompt đã duyệt (Phase 02)</summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-xs">{openaiPrompt}</pre>
            <CopyButton text={openaiPrompt} />
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Xác nhận</CardTitle>
          {latest ? (
            <CardDescription>
              Đã xác nhận lúc {new Date(latest.createdAt).toLocaleString("vi-VN")} ({latest.typographyMode === "TEXT_LAYER" ? "lớp chữ chính xác" : "chữ AI"}). Xác nhận lại sẽ tạo bản ghi mới; bản cũ được giữ.
            </CardDescription>
          ) : null}
        </CardHeader>
        <CardContent>
          <ActionForm action={confirmContextAction.bind(null, ctx.project.id, plan.id)} submitLabel="Xác nhận và sang bước 3" testId="confirm-form">
            <fieldset className="flex flex-col gap-2 text-sm">
              <legend className="mb-1 text-xs font-medium">Chế độ chữ</legend>
              {(["AI_TEXT", "TEXT_LAYER"] as const).map((m) => (
                <label key={m} className="flex items-start gap-2">
                  <input type="radio" name="typographyMode" value={m} defaultChecked={(latest?.typographyMode ?? "AI_TEXT") === m} className="mt-1" />
                  <span>{TYPOGRAPHY_MODE_LABEL[m]}</span>
                </label>
              ))}
            </fieldset>
            <fieldset className="flex flex-col gap-2 text-sm">
              <legend className="mb-1 text-xs font-medium">Ảnh tham chiếu gửi cho AI (chỉ ảnh đã tải lên)</legend>
              {refsList.length === 0 ? <p className="text-xs text-muted-foreground">Chưa có ảnh tham chiếu.</p> : null}
              {refsList.map((r) => (
                <label key={r.id} className="flex items-center gap-2">
                  <input type="checkbox" name="referenceIds" value={r.id} disabled={r.imageStatus !== "UPLOADED"} defaultChecked={r.imageStatus === "UPLOADED" && (prevRefs.has(r.id) || (!latest && briefRefIds.has(r.id)))} />
                  {r.thumbKey && thumbs[r.thumbKey] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumbs[r.thumbKey]} alt="" className="h-8 w-12 rounded object-cover" />
                  ) : null}
                  <span>
                    {r.title} {r.goldenCode ? <Badge variant="gold">{r.goldenCode}</Badge> : null}
                    {r.imageStatus !== "UPLOADED" ? <span className="text-xs text-warning"> — chưa có ảnh gốc</span> : null}
                  </span>
                </label>
              ))}
            </fieldset>
            {collection.length ? (
              <fieldset className="flex flex-col gap-2 text-sm">
                <legend className="mb-1 text-xs font-medium">Giữ đồng bộ bộ sưu tập: dùng artwork đã chọn làm tham chiếu</legend>
                {collection.map((c) => {
                  const v = ws.versions.find((x) => x.id === c.currentVersionId)!;
                  return (
                    <label key={c.id} className="flex items-center gap-2">
                      <input type="checkbox" name="referenceVersionIds" value={v.id} defaultChecked={prevVers.has(v.id)} />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {urls[v.previewKey] ? <img src={urls[v.previewKey]} alt="" className="h-8 w-12 rounded object-cover" /> : null}
                      <span>{c.code}</span>
                    </label>
                  );
                })}
                <p className="text-xs text-muted-foreground">Không đảm bảo nhân vật giống hệt; mỗi artwork vẫn là một tệp riêng (không ghép).</p>
              </fieldset>
            ) : null}
            <Textarea name="notes" rows={2} placeholder="Ghi chú thêm cho AI (không thay đổi yêu cầu đã duyệt)" aria-label="Ghi chú" defaultValue={latest ? ((latest.snapshot as { notes?: string | null }).notes ?? "") : ""} />
            <fieldset className="flex flex-col gap-1 text-sm">
              <legend className="mb-1 text-xs font-medium">Tôi đã kiểm tra</legend>
              <label className="flex gap-2"><input type="checkbox" name="cExactText" /> Chữ tiếng Việt chính xác</label>
              <label className="flex gap-2"><input type="checkbox" name="cFormat" /> Tỉ lệ và kích thước</label>
              <label className="flex gap-2"><input type="checkbox" name="cBrief" /> Câu chuyện, phong cách, bố cục, bảng màu, nhân vật, chữ ký</label>
              <label className="flex gap-2"><input type="checkbox" name="cReferences" /> Ảnh tham chiếu đã chọn</label>
            </fieldset>
          </ActionForm>
          {ctx.plans.length > 1 ? <Alert className="mt-3">Mỗi artwork trong bộ được xác nhận và tạo riêng.</Alert> : null}
        </CardContent>
      </Card>
    </div>
  );
}
