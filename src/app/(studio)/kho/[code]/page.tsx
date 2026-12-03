import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/artwork/action-form";
import { ImageViewer } from "@/components/artwork/image-viewer";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { requireMember } from "@/lib/auth";
import { candidateStorage } from "@/lib/storage/supabase";
import { VERSION_KIND_LABEL } from "@/modules/artwork/constants";
import { MASTER_STATUS_LABEL, PRINT_STATUS_LABEL, getMasterDetail } from "@/modules/library/library";
import { PRODUCTION_FEATURES_RETIRED, getPrintSpecs } from "@/modules/library/print-spec";
import { PROVIDER_KIND_LABEL, QC_STATUS_LABEL, type QcStatus } from "@/modules/quality/constants";
import type { QcItem } from "@/modules/quality/technical-qc";
import { archiveAction, metadataAction, printStatusAction, specCheckAction } from "../actions";

export const dynamic = "force-dynamic";

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <>
    <dt className="text-muted-foreground">{k}</dt>
    <dd>{v ?? <span className="text-muted-foreground">Không có dữ liệu</span>}</dd>
  </>
);

export default async function MasterDetailPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { supabase, role } = await requireMember();
  const d = await getMasterDetail(supabase, code);
  if (!d) notFound();
  const { item: m } = d;
  const founder = role === "FOUNDER";
  const v = m.approval?.version ?? null;
  const urls = v ? await candidateStorage(supabase).signedUrls([v.previewKey], 1800) : {};
  // Phase 05.3: production downloads / print checks are retired from the interface (data and module kept).
  const specs = founder && !PRODUCTION_FEATURES_RETIRED ? await getPrintSpecs(supabase) : [];
  const f = d.founder[0] ?? null;
  const qcItems = (d.qc?.checks as unknown as QcItem[]) ?? [];

  return (
    <>
      <Link href="/kho" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Kho Artwork
      </Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight" data-testid="master-code">
          {m.code}
        </h1>
        <span className="text-lg">{m.title}</span>
        <Badge variant={m.status === "ACTIVE" ? "success" : "outline"} data-testid="master-status">
          {MASTER_STATUS_LABEL[m.status]}
        </Badge>
        <Badge variant="outline" data-testid="print-status">
          {PRINT_STATUS_LABEL[m.printStatus]}
        </Badge>
      </div>
      {m.status !== "ACTIVE" ? <Alert variant="warning" className="mb-4">{m.statusReason ? `Lý do: ${m.statusReason}. ` : ""}Không dùng cho bàn giao chính thức mới. Lịch sử bàn giao trước đó được giữ.</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardContent className="p-4">
              {v ? <ImageViewer src={urls[v.previewKey] ?? null} alt={m.title} testId="master-preview" /> : <Alert>Không có phiên bản đang được phê duyệt.</Alert>}
              {founder && m.status === "ACTIVE" ? (
                <div className="mt-3 flex flex-wrap gap-3 text-sm" data-testid="master-downloads">
                  <a className="underline" href={`/kho/${m.code}/tai-xuong?loai=goc`}>
                    Tải bản gốc (không nén)
                  </a>
                  <a className="underline" href={`/kho/${m.code}/tai-xuong?loai=xem-truoc`}>
                    Tải ảnh xem trước (WebP)
                  </a>
                  {specs.map((s) => (
                    <a key={s.id} className="underline" href={`/kho/${m.code}/tai-xuong?loai=san-xuat&spec=${s.id}`}>
                      Bản sản xuất: {s.name}
                    </a>
                  ))}
                  <a className="underline" href={`/kho/goi?a=${m.code}&ho=EXTERNAL&dang=zip`}>
                    Gói bàn giao (ZIP)
                  </a>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Thông số</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[180px_1fr] gap-x-3 gap-y-1 text-sm" data-testid="master-specs">
                <Row k="Chữ tiếng Việt" v={<strong>«{m.plan.exactText}»</strong>} />
                <Row k="Dòng sản phẩm" v={m.productLineCode} />
                <Row k="Bộ sưu tập" v={m.collection ? <Link className="underline" href={`/kho/bo/${m.collection.code}`}>{m.collection.code} · {m.collection.name}</Link> : "Artwork đơn"} />
                <Row k="Kích thước vật lý" v={`${Number(m.plan.widthCm)}×${Number(m.plan.heightCm)} cm · ${m.plan.aspectRatio} · ${m.plan.shape}`} />
                <Row k="Kích thước pixel" v={v ? `${v.width}×${v.height} px · ${v.mimeType} · ${(v.fileSizeBytes / 1048576).toFixed(2)} MB` : null} />
                <Row k="SHA-256" v={m.approval ? <code className="text-xs">{m.approval.sha256}</code> : null} />
                <Row k="Phong cách / thẻ" v={[m.style, ...m.tags].filter(Boolean).join(" · ") || null} />
                <Row k="Nguồn tạo" v={v ? `${PROVIDER_KIND_LABEL[v.provider ?? "MANUAL"] ?? v.provider} ${v.model ?? ""} · v${v.versionNumber} (${VERSION_KIND_LABEL[v.kind]})` : null} />
                <Row k="Dự án" v={<Link className="underline" href={`/studio/${m.project.id}?buoc=6&tp=${m.artworkPlanId}${m.approval ? `&qv=${m.approval.versionId}` : ""}`}>{m.project.code} · {m.project.name}</Link>} />
                <Row k="Master Design Brief" v={<Link className="underline" href={`/y-tuong/${m.project.id}?buoc=4`}>v{d.brief.version} ({d.brief.status})</Link>} />
                <Row k="Phê duyệt" v={m.approval ? new Date(m.approval.approvedAt).toLocaleString("vi-VN") : null} />
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Đánh giá</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm" data-testid="master-assessments">
              {f ? (
                <p>
                  Nhà sáng lập: thẩm mỹ <strong>{f.aestheticScore}</strong> · thương mại <strong>{f.commercialScore}</strong> · tự tin {f.confidence}
                  {f.firstImpression ? ` · “${f.firstImpression}”` : ""}
                </p>
              ) : (
                <p className="text-muted-foreground">Không có đánh giá của nhà sáng lập.</p>
              )}
              {d.ai.length ? (
                d.ai.map((e) => (
                  <p key={e.id}>
                    {PROVIDER_KIND_LABEL[e.provider]} {e.model ?? ""}: {e.aestheticScore}/{e.commercialScore} · {e.confidence}
                  </p>
                ))
              ) : (
                <p className="text-muted-foreground">Không có đánh giá AI.</p>
              )}
              <p>
                Kiểm tra kỹ thuật: {d.qc ? `${QC_STATUS_LABEL[d.qc.status as QcStatus]} (${new Date(d.qc.createdAt).toLocaleString("vi-VN")})` : "Không có"} ·{" "}
                {qcItems.filter((i) => i.status === "PASS").length}/{qcItems.length} mục đạt
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Lịch sử</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 text-xs md:grid-cols-2">
              <div>
                <p className="mb-1 font-medium">Phiên bản</p>
                <ul>
                  {d.versions.map((x) => (
                    <li key={x.id}>
                      v{x.versionNumber} · {VERSION_KIND_LABEL[x.kind]} {x.id === m.approval?.versionId ? "· ĐANG DUYỆT" : ""}
                    </li>
                  ))}
                </ul>
                <p className="mb-1 mt-3 font-medium">Phê duyệt</p>
                <ul data-testid="approval-history">
                  {d.approvals.map((a) => (
                    <li key={a.id}>
                      v{(a.version as unknown as { versionNumber: number }).versionNumber} · {a.status} · {new Date(a.approvedAt).toLocaleString("vi-VN")}
                      {a.revokeReason ? ` · thu hồi: ${a.revokeReason}` : ""}
                    </li>
                  ))}
                </ul>
                {d.related.length ? (
                  <>
                    <p className="mb-1 mt-3 font-medium">Cùng bộ sưu tập</p>
                    {d.related.map((r) => (
                      <Link key={r.id} className="mr-2 underline" href={`/kho/${r.code}`}>
                        {r.code}
                      </Link>
                    ))}
                  </>
                ) : null}
              </div>
              <div>
                <p className="mb-1 font-medium">Bàn giao / xuất tệp</p>
                <ul data-testid="handover-history">
                  {d.exports.length ? d.exports.map((e) => (
                    <li key={e.id}>
                      {new Date(e.createdAt).toLocaleString("vi-VN")} · {e.kind} · {e.profile} · {e.status}
                      {e.errorMessage ? ` · ${e.errorMessage}` : ""}
                    </li>
                  )) : <li className="text-muted-foreground">Chưa xuất lần nào.</li>}
                </ul>
                <p className="mb-1 mt-3 font-medium">Sự kiện</p>
                <ul>
                  {d.events.map((e) => (
                    <li key={e.id}>
                      {new Date(e.createdAt).toLocaleString("vi-VN")} · {e.action}
                    </li>
                  ))}
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>

        {founder ? (
          <aside className="flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Thông tin hiển thị</CardTitle>
                <CardDescription>Đổi tên không đổi mã {m.code}.</CardDescription>
              </CardHeader>
              <CardContent>
                <ActionForm action={metadataAction.bind(null, m.code, m.id)} submitLabel="Lưu" testId="metadata-form">
                  <Input name="title" defaultValue={m.title} aria-label="Tên artwork" />
                  <Input name="style" defaultValue={m.style ?? ""} placeholder="Phong cách" aria-label="Phong cách" />
                  <Input name="tags" defaultValue={m.tags.join(", ")} placeholder="Thẻ, cách nhau dấu phẩy" aria-label="Thẻ" />
                </ActionForm>
              </CardContent>
            </Card>
            {m.status === "ACTIVE" && !PRODUCTION_FEATURES_RETIRED ? (
              <Card data-testid="print-validation">
                <CardHeader>
                  <CardTitle className="text-sm">Kiểm tra in</CardTitle>
                  <CardDescription>Kiểm tra thông số là kỹ thuật; chỉ “Mẫu in thử đã duyệt” xác nhận in thực tế (do người xác nhận).</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 text-sm">
                  {specs.length ? (
                    <ActionForm action={specCheckAction.bind(null, m.code, m.id)} submitLabel="Đối chiếu thông số nhà in" variant="outline">
                      <Select name="spec" aria-label="Thông số nhà in">
                        {specs.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </Select>
                    </ActionForm>
                  ) : (
                    <p className="text-muted-foreground">Chưa có thông số nhà in (Cài đặt → Thông số nhà in).</p>
                  )}
                  <ActionForm action={printStatusAction.bind(null, m.code, m.id)} submitLabel="Cập nhật" variant="outline">
                    <Select name="status" defaultValue="PRINT_SAMPLE_PENDING" aria-label="Trạng thái in">
                      <option value="PRINT_SAMPLE_PENDING">Chờ mẫu in thử</option>
                      <option value="PRINT_SAMPLE_APPROVED">Mẫu in thử đã duyệt</option>
                    </Select>
                    <Textarea name="note" rows={2} placeholder="Bằng chứng: nhà cung cấp, chất liệu, ngày, nhận xét" aria-label="Bằng chứng in" />
                    <label className="flex gap-2 text-xs">
                      <input type="checkbox" name="confirm" /> Tôi đã xem mẫu in thực tế.
                    </label>
                  </ActionForm>
                </CardContent>
              </Card>
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">{m.status === "ARCHIVED" ? "Khôi phục" : "Lưu trữ"}</CardTitle>
                <CardDescription>Không xóa tệp gốc. Thu hồi phê duyệt thực hiện ở Artwork Studio → Bước 6.</CardDescription>
              </CardHeader>
              <CardContent>
                <ActionForm action={archiveAction.bind(null, m.code, m.id, m.status !== "ARCHIVED")} submitLabel={m.status === "ARCHIVED" ? "Khôi phục" : "Lưu trữ"} variant="outline">
                  <Input name="reason" placeholder="Lý do (bắt buộc)" aria-label="Lý do lưu trữ" />
                </ActionForm>
              </CardContent>
            </Card>
          </aside>
        ) : null}
      </div>
    </>
  );
}
