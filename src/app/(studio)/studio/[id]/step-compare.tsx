import { Star } from "lucide-react";
import Link from "next/link";
import { ActionForm } from "@/components/artwork/action-form";
import { DerivativeForm } from "@/components/artwork/derivative-form";
import { ImageViewer } from "@/components/artwork/image-viewer";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import type { Tables } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";
import { CANDIDATE_STATUS_LABEL, CHECK_STATUS_LABEL, VERSION_KIND_LABEL } from "@/modules/artwork/constants";
import type { ApprovedContext } from "@/modules/artwork/engine";
import type { ImageSettings } from "@/modules/artwork/image-settings";
import type { CheckItem } from "@/modules/artwork/image";
import { IMAGE_PROVIDER_LABEL, imageProviderStatuses } from "@/modules/artwork/providers/registry";
import { FONTS } from "@/modules/artwork/typography";
import type { CandidateAction, StudioWorkspace } from "@/modules/artwork/versions";
import { candidateActionAction, derivativeAction, manualRevisionAction, refineAction } from "../actions";

type Search = { c?: string; an?: string; ss?: string; loc?: string; vs?: string };
/** Phase 04 summary per version (QC status, latest AI scores, latest founder score). */
export type QualitySummary = Record<string, { qc: string | null; ai: { a: number; c: number; conf: string | null; provider: string } | null; founder: { a: number; c: number } | null; approved: boolean }>;
type Version = Tables<"ArtworkVersion">;
type Candidate = Tables<"ArtworkCandidate">;

export function StepCompare({
  ctx,
  plan,
  ws,
  urls,
  search,
  requestKey,
  settings,
  href,
  quality = {},
}: {
  ctx: ApprovedContext;
  plan: Tables<"ArtworkPlan">;
  ws: StudioWorkspace;
  urls: Record<string, string>;
  search: Search;
  requestKey: string;
  settings: ImageSettings;
  href: (q: Record<string, string | number | undefined>) => string;
  quality?: QualitySummary;
}) {
  const blind = search.an === "1";
  const filter = search.loc ?? "active";
  const all = ws.candidates.filter((c) => c.artworkPlanId === plan.id);
  const shown = all.filter((c) => (filter === "rejected" ? c.status === "REJECTED" : filter === "archived" ? c.status === "ARCHIVED" : !["REJECTED", "ARCHIVED"].includes(c.status)));
  const compare = (search.ss ?? "").split(",").filter((x) => all.some((c) => c.id === x)).slice(0, 2);
  const selected = all.find((c) => c.id === search.c) ?? null;
  const keep = { an: search.an, loc: search.loc };
  const versionOf = (c: Candidate) => ws.versions.find((v) => v.id === c.currentVersionId) ?? null;
  const name = (c: Candidate, i: number) => (blind ? `Phương án #${i + 1}` : c.code);
  const indexOf = (c: Candidate) => all.indexOf(c);

  if (all.length === 0) {
    return (
      <Alert>
        Chưa có phương án nào cho {plan.designCode}. Tạo ở <Link className="underline" href={href({ buoc: 3 })}>bước 3</Link> hoặc tải ảnh thủ công.
      </Alert>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {[
          { k: "active", label: `Đang xem xét (${all.filter((c) => !["REJECTED", "ARCHIVED"].includes(c.status)).length})` },
          { k: "rejected", label: `Đã loại (${all.filter((c) => c.status === "REJECTED").length})` },
          { k: "archived", label: `Lưu trữ (${all.filter((c) => c.status === "ARCHIVED").length})` },
        ].map((f) => (
          <Link key={f.k} href={href({ ...keep, loc: f.k })} className={cn("rounded-md border px-3 py-1", filter === f.k ? "border-primary bg-primary/5" : "hover:bg-muted")}>
            {f.label}
          </Link>
        ))}
        <Link href={href({ ...keep, an: blind ? undefined : "1", c: search.c })} className="ml-auto rounded-md border px-3 py-1 hover:bg-muted" data-testid="blind-toggle">
          {blind ? "Hiện tên nhà cung cấp" : "So sánh ẩn danh (ẩn nhà cung cấp)"}
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="candidate-gallery">
        {shown.map((c) => {
          const v = versionOf(c);
          const check = v ? ws.checks.find((k) => k.versionId === v.id) : null;
          const inCompare = compare.includes(c.id);
          const nextCompare = inCompare ? compare.filter((x) => x !== c.id) : [...compare, c.id].slice(-2);
          return (
            <Card key={c.id} className={cn(selected?.id === c.id && "ring-2 ring-primary")} data-testid="candidate-card">
              <CardContent className="flex flex-col gap-2 p-3">
                <ImageViewer src={v ? (urls[v.previewKey] ?? null) : null} alt={name(c, indexOf(c))} />
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold" data-testid="candidate-name">{name(c, indexOf(c))}</span>
                  {c.favorite ? <Star className="size-3.5 fill-gold text-gold" aria-label="Yêu thích" /> : null}
                  <Badge variant={c.status === "SELECTED_FOR_REVIEW" ? "success" : c.status === "SHORTLISTED" ? "gold" : c.status === "REJECTED" ? "destructive" : "outline"}>{CANDIDATE_STATUS_LABEL[c.status]}</Badge>
                  {check ? <Badge variant={check.status === "PASSED" ? "success" : check.status === "WARNING" ? "warning" : "destructive"}>{CHECK_STATUS_LABEL[check.status]}</Badge> : null}
                  {!blind ? <span className="text-muted-foreground">{IMAGE_PROVIDER_LABEL[c.sourceProvider as "OPENAI"] ?? c.sourceProvider}</span> : null}
                  {v ? <span className="text-muted-foreground">v{v.versionNumber}</span> : null}
                </div>
                {v && quality[v.id] ? (
                  <div className="flex flex-wrap gap-2 text-xs" data-testid="candidate-quality">
                    {quality[v.id]!.approved ? <Badge variant="success">Đã phê duyệt</Badge> : null}
                    <span>QC: {quality[v.id]!.qc ?? "chưa chạy"}</span>
                    {!blind && quality[v.id]!.ai ? <span>AI {quality[v.id]!.ai!.a}/{quality[v.id]!.ai!.c} ({quality[v.id]!.ai!.provider}{quality[v.id]!.ai!.conf ? `, ${quality[v.id]!.ai!.conf}` : ""})</span> : null}
                    {quality[v.id]!.founder ? <span>Nhà sáng lập {quality[v.id]!.founder!.a}/{quality[v.id]!.founder!.c}</span> : null}
                  </div>
                ) : null}
                <div className="flex gap-2 text-xs">
                  <Link className="underline" href={href({ ...keep, c: c.id, ss: compare.join(",") || undefined })} data-testid="open-candidate">
                    Chi tiết
                  </Link>
                  <Link className="underline" href={href({ ...keep, c: search.c, ss: nextCompare.join(",") || undefined })} data-testid="compare-toggle">
                    {inCompare ? "Bỏ so sánh" : "So sánh"}
                  </Link>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {compare.length === 2 ? (
        <Card data-testid="side-by-side">
          <CardHeader>
            <CardTitle className="text-base">So sánh song song{blind ? " (ẩn danh)" : ""}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {compare.map((id) => {
              const c = all.find((x) => x.id === id)!;
              const v = versionOf(c);
              return (
                <div key={id} className="flex flex-col gap-2">
                  <ImageViewer src={v ? (urls[v.previewKey] ?? null) : null} alt={name(c, indexOf(c))} />
                  <MetaLine c={c} v={v} ws={ws} blind={blind} label={name(c, indexOf(c))} />
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      {selected ? (
        <CandidateDetail ctx={ctx} plan={plan} ws={ws} urls={urls} c={selected} label={name(selected, indexOf(selected))} blind={blind} requestKey={requestKey} settings={settings} href={href} compareVersion={search.vs} keep={keep} />
      ) : (
        <p className="text-sm text-muted-foreground">Chọn “Chi tiết” để xem lớn, xem lịch sử phiên bản, chỉnh sửa và chọn phương án.</p>
      )}
    </div>
  );
}

function costOf(v: Version | null, ws: StudioWorkspace) {
  if (!v) return "—";
  if (!v.attemptId) return v.kind === "MANUAL_IMPORT" || v.kind === "MANUAL_REVISION" ? "0 VND API (thủ công)" : "0 VND (xử lý trên máy chủ)";
  const a = ws.attempts.find((x) => x.id === v.attemptId);
  const u = ws.usage.find((x) => x.id === a?.usageLogId);
  if (!u) return "—";
  return `${(u.actualCostVnd ?? u.estimatedCostVnd).toLocaleString("vi-VN")} VND (${u.costStatus === "ACTUAL" ? "thực tế" : u.costStatus === "ESTIMATED" ? "ước tính" : "miễn phí"})`;
}

function MetaLine({ c, v, ws, blind, label }: { c: Candidate; v: Version | null; ws: StudioWorkspace; blind: boolean; label: string }) {
  const a = v?.attemptId ? ws.attempts.find((x) => x.id === v.attemptId) : null;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs" data-testid="candidate-meta">
      <dt className="text-muted-foreground">Phương án</dt>
      <dd>{label}</dd>
      <dt className="text-muted-foreground">Artwork</dt>
      <dd>{c.code.replace(/-C\d+$/, "")}</dd>
      <dt className="text-muted-foreground">Nhà cung cấp</dt>
      <dd>{blind ? "Ẩn (so sánh ẩn danh)" : `${IMAGE_PROVIDER_LABEL[(v?.provider ?? c.sourceProvider) as "OPENAI"] ?? "Thủ công"}${v?.externalSource ? ` · ${v.externalSource}` : ""}`}</dd>
      <dt className="text-muted-foreground">Model</dt>
      <dd>{blind ? "Ẩn" : (v?.model ?? "—")}</dd>
      <dt className="text-muted-foreground">Kích thước</dt>
      <dd>{v ? `${v.width}×${v.height} px · ${v.mimeType.replace("image/", "").toUpperCase()} · ${(v.fileSizeBytes / 1048576).toFixed(2)} MB` : "—"}</dd>
      <dt className="text-muted-foreground">Chi phí</dt>
      <dd>{costOf(v, ws)}</dd>
      <dt className="text-muted-foreground">Phiên bản</dt>
      <dd>{v ? `v${v.versionNumber} · ${VERSION_KIND_LABEL[v.kind]}` : "—"}</dd>
      <dt className="text-muted-foreground">Thời gian tạo</dt>
      <dd>{v ? `${new Date(v.createdAt).toLocaleString("vi-VN")}${a?.durationMs ? ` (${(a.durationMs / 1000).toFixed(1)} giây)` : ""}` : "—"}</dd>
    </dl>
  );
}

const ACTIONS: { action: CandidateAction; label: string; when: (c: Candidate) => boolean; reason?: boolean; variant?: "outline" | "destructive" | "default" }[] = [
  { action: "FAVORITE", label: "Yêu thích", when: (c) => !c.favorite, variant: "outline" },
  { action: "UNFAVORITE", label: "Bỏ yêu thích", when: (c) => c.favorite, variant: "outline" },
  { action: "SHORTLIST", label: "Đưa vào danh sách chọn", when: (c) => c.status === "ACTIVE", reason: true, variant: "outline" },
  { action: "UNSHORTLIST", label: "Bỏ khỏi danh sách chọn", when: (c) => c.status === "SHORTLISTED", variant: "outline" },
  { action: "SELECT_FOR_REVIEW", label: "Chuyển kiểm duyệt", when: (c) => ["ACTIVE", "SHORTLISTED"].includes(c.status), reason: true, variant: "default" },
  { action: "UNSELECT_FOR_REVIEW", label: "Rút khỏi kiểm duyệt", when: (c) => c.status === "SELECTED_FOR_REVIEW", variant: "outline" },
  { action: "REJECT", label: "Loại", when: (c) => ["ACTIVE", "SHORTLISTED"].includes(c.status), reason: true, variant: "destructive" },
  { action: "RESTORE", label: "Khôi phục", when: (c) => ["REJECTED", "ARCHIVED"].includes(c.status), variant: "outline" },
  { action: "ARCHIVE", label: "Lưu trữ (ẩn, không xóa)", when: (c) => c.status === "REJECTED", reason: true, variant: "outline" },
];

function CandidateDetail({
  ctx,
  plan,
  ws,
  urls,
  c,
  label,
  blind,
  requestKey,
  settings,
  href,
  compareVersion,
  keep,
}: {
  ctx: ApprovedContext;
  plan: Tables<"ArtworkPlan">;
  ws: StudioWorkspace;
  urls: Record<string, string>;
  c: Candidate;
  label: string;
  blind: boolean;
  requestKey: string;
  settings: ImageSettings;
  href: (q: Record<string, string | number | undefined>) => string;
  compareVersion?: string;
  keep: Record<string, string | undefined>;
}) {
  const versions = ws.versions.filter((v) => v.candidateId === c.id).sort((a, b) => b.versionNumber - a.versionNumber);
  const current = versions.find((v) => v.id === c.currentVersionId) ?? versions[0]!;
  const other = versions.find((v) => v.id === compareVersion && v.id !== current.id) ?? null;
  const check = ws.checks.find((k) => k.versionId === current.id);
  const conf = ws.confirmations.find((x) => x.artworkPlanId === plan.id && x.briefId === ctx.brief.id);
  const editable = !["REJECTED", "ARCHIVED", "SELECTED_FOR_REVIEW"].includes(c.status);
  const providers = imageProviderStatuses(settings).filter((p) => p.id !== "MANUAL");
  const events = ws.events.filter((e) => e.candidateId === c.id);
  const projectId = ctx.project.id;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_380px]" data-testid="candidate-detail">
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {label} · v{current.versionNumber}
            </CardTitle>
            <CardDescription>Chữ yêu cầu: «{plan.exactText}». Kiểm tra từng dấu bằng mắt; AI không xác minh chữ ở giai đoạn này.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {other ? (
              <div className="grid gap-3 md:grid-cols-2" data-testid="version-compare">
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">Trước: v{other.versionNumber}</p>
                  <ImageViewer src={urls[other.previewKey] ?? null} alt={`v${other.versionNumber}`} />
                </div>
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">Đang chọn: v{current.versionNumber}</p>
                  <ImageViewer src={urls[current.previewKey] ?? null} alt={`v${current.versionNumber}`} />
                </div>
              </div>
            ) : (
              <ImageViewer src={urls[current.previewKey] ?? null} alt={label} testId="main-preview" />
            )}
            <a className="text-xs underline" href={`/studio/${projectId}/tai-xuong?v=${current.id}`}>
              Tải bản gốc (không nén)
            </a>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Lịch sử phiên bản</CardTitle>
            <CardDescription>Mỗi chỉnh sửa là một phiên bản mới. Không phiên bản nào bị ghi đè hoặc xóa.</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-2" data-testid="version-history">
              {versions.map((v) => (
                <li key={v.id} className={cn("flex flex-wrap items-center gap-3 rounded-md border p-2 text-xs", v.id === current.id && "border-primary")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {urls[v.previewKey] ? <img src={urls[v.previewKey]} alt="" className="h-12 w-18 rounded object-cover" /> : null}
                  <span className="font-semibold">v{v.versionNumber}</span>
                  <span>{VERSION_KIND_LABEL[v.kind]}</span>
                  {v.parentVersionId ? <span className="text-muted-foreground">từ v{versions.find((x) => x.id === v.parentVersionId)?.versionNumber}</span> : null}
                  {v.instructions ? <span className="max-w-xs text-muted-foreground">“{v.instructions}”</span> : null}
                  <span className="text-muted-foreground">{costOf(v, ws)}</span>
                  {v.id !== current.id ? (
                    <>
                      <Link className="underline" href={href({ ...keep, c: c.id, vs: v.id })}>
                        So sánh trước/sau
                      </Link>
                      {editable || c.status === "ACTIVE" || c.status === "SHORTLISTED" ? (
                        <ActionForm action={candidateActionAction.bind(null, projectId, c.id, "SELECT_VERSION")} submitLabel="Chọn phiên bản này" variant="outline" className="flex items-center gap-2">
                          <input type="hidden" name="versionId" value={v.id} />
                          <input type="hidden" name="reason" value={`Chọn v${v.versionNumber}`} />
                        </ActionForm>
                      ) : null}
                    </>
                  ) : (
                    <Badge variant="success">Đang chọn</Badge>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        {editable && conf ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Chỉnh sửa (tạo phiên bản mới)</CardTitle>
              <CardDescription>Chỉnh sửa không đảm bảo giữ nguyên mọi chi tiết, cũng không đảm bảo đẹp hơn. Luôn so sánh trước/sau.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 lg:grid-cols-2">
              <ActionForm action={refineAction.bind(null, projectId, plan.id, current.id)} submitLabel="Chỉnh sửa bằng AI" testId="refine-form">
                <input type="hidden" name="requestKey" value={requestKey} />
                <Textarea name="instructions" rows={3} placeholder="Ví dụ: Màu sắc nổi bật hơn. Giữ nguyên nhân vật và bố cục." aria-label="Yêu cầu chỉnh sửa" />
                <Select name="provider" aria-label="Nhà cung cấp chỉnh sửa" defaultValue={providers.find((p) => p.ready && p.isPaid && p.edit)?.id ?? "MOCK"}>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id} disabled={!p.ready || !p.edit}>
                      {p.label}
                      {!p.ready ? " (chưa sẵn sàng)" : ""}
                    </option>
                  ))}
                </Select>
                <label className="flex gap-2 text-xs">
                  <input type="checkbox" name="confirmPaid" /> Tôi đồng ý chi phí chỉnh sửa (nếu dùng OpenAI/Gemini).
                </label>
                <label className="flex gap-2 text-xs">
                  <input type="checkbox" name="acknowledgeRatio" /> Nếu nhà cung cấp không giữ đúng tỉ lệ, tôi sẽ cắt/thêm viền sau.
                </label>
              </ActionForm>
              <ActionForm action={manualRevisionAction.bind(null, projectId, current.id)} submitLabel="Tải bản chỉnh sửa thủ công" testId="manual-revision-form">
                <input type="hidden" name="requestKey" value={requestKey} />
                <Textarea name="instructions" rows={2} placeholder="Yêu cầu chỉnh sửa đã dùng ở ChatGPT/Gemini" aria-label="Yêu cầu chỉnh sửa thủ công" />
                <input type="file" name="file" accept="image/png,image/jpeg,image/webp" className="text-sm" aria-label="Ảnh đã chỉnh sửa" />
                <Select name="externalSource" defaultValue="ChatGPT" aria-label="Nguồn">
                  <option>ChatGPT</option>
                  <option>Gemini</option>
                  <option>Khác</option>
                </Select>
              </ActionForm>
            </CardContent>
          </Card>
        ) : null}

        {editable ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Chữ chính xác, chữ ký HOMIES, tỉ lệ</CardTitle>
              <CardDescription>Xử lý trên máy chủ (không gọi AI). Bản gốc giữ nguyên; kết quả lưu thành phiên bản mới.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 lg:grid-cols-3">
              <DerivativeForm action={derivativeAction.bind(null, projectId, "TEXT_LAYER", current.id)} requestKey={requestKey} saveLabel="Lưu lớp chữ" testId="text-layer-form">
                <p className="text-xs font-medium">Lớp chữ chính xác</p>
                <Textarea name="text" rows={2} defaultValue={plan.exactText} aria-label="Nội dung chữ (chỉ đổi xuống dòng)" />
                <Select name="fontId" defaultValue="be-vietnam-pro-extrabold" aria-label="Font">
                  {Object.entries(FONTS).map(([id, f]) => (
                    <option key={id} value={id}>
                      {f.label}
                    </option>
                  ))}
                </Select>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label>Cỡ (% chiều cao)<Input name="sizePct" type="number" step="0.5" defaultValue={9} /></label>
                  <label>Màu<Input name="color" defaultValue="#FFFFFF" /></label>
                  <label>Ngang (%)<Input name="xPct" type="number" defaultValue={50} /></label>
                  <label>Dọc (%)<Input name="yPct" type="number" defaultValue={30} /></label>
                  <label>Rộng tối đa (%)<Input name="maxWidthPct" type="number" defaultValue={70} /></label>
                  <label>Giãn dòng (%)<Input name="lineSpacingPct" type="number" defaultValue={0} /></label>
                  <label>
                    Căn lề
                    <Select name="align" defaultValue="centre">
                      <option value="left">Trái</option>
                      <option value="centre">Giữa</option>
                      <option value="right">Phải</option>
                    </Select>
                  </label>
                  <label className="flex items-end gap-1"><input type="checkbox" name="outline" /> Viền chữ</label>
                  <label>Màu viền<Input name="outlineColor" defaultValue="#000000" /></label>
                  <label>Độ dày viền (px)<Input name="outlinePx" type="number" defaultValue={3} /></label>
                </div>
              </DerivativeForm>
              <DerivativeForm action={derivativeAction.bind(null, projectId, "SIGNATURE", current.id)} requestKey={requestKey} saveLabel="Lưu chữ ký" testId="signature-form">
                <p className="text-xs font-medium">Chữ ký HOMIES (chữ thường, không logo, không khẩu hiệu)</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <label>Cao (% ảnh)<Input name="heightPct" type="number" step="0.1" defaultValue={3.2} /></label>
                  <label>Lề (%)<Input name="marginPct" type="number" step="0.5" defaultValue={3} /></label>
                  <label>Màu<Input name="color" defaultValue="#FFFFFF" /></label>
                  <label>
                    Vị trí
                    <Select name="position" defaultValue="bottom-right">
                      <option value="bottom-right">Dưới phải</option>
                      <option value="bottom-left">Dưới trái</option>
                    </Select>
                  </label>
                </div>
                <label className="flex gap-2 text-xs">
                  <input type="checkbox" name="confirmNoExisting" /> Tôi đã kiểm tra: ảnh chưa có chữ HOMIES.
                </label>
              </DerivativeForm>
              <DerivativeForm action={derivativeAction.bind(null, projectId, "CROP_PAD", current.id)} requestKey={requestKey} saveLabel="Lưu ảnh đúng tỉ lệ" testId="crop-pad-form">
                <p className="text-xs font-medium">Đưa về tỉ lệ {plan.aspectRatio} (không kéo giãn)</p>
                <input type="hidden" name="targetRatio" value={plan.aspectRatio} />
                <Select name="mode" defaultValue="CROP" aria-label="Cách làm">
                  <option value="CROP">Cắt bớt cạnh</option>
                  <option value="PAD">Thêm viền</option>
                </Select>
                <Select name="gravity" defaultValue="center" aria-label="Giữ phần">
                  <option value="center">Giữa</option>
                  <option value="north">Trên</option>
                  <option value="south">Dưới</option>
                  <option value="west">Trái</option>
                  <option value="east">Phải</option>
                </Select>
                <Input name="background" defaultValue="#FFFFFF" aria-label="Màu viền" />
              </DerivativeForm>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Thông tin</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="rounded-md bg-muted p-2 text-sm">
              <span className="text-xs text-muted-foreground">Chữ tiếng Việt chính xác</span>
              <p className="font-semibold">{plan.exactText}</p>
            </div>
            <MetaLine c={c} v={current} ws={ws} blind={blind} label={label} />
            {check ? (
              <div data-testid="technical-check">
                <Badge variant={check.status === "PASSED" ? "success" : check.status === "WARNING" ? "warning" : "destructive"}>{CHECK_STATUS_LABEL[check.status]}</Badge>
                <ul className="mt-2 space-y-1 text-xs">
                  {(check.checks as unknown as CheckItem[]).map((i) => (
                    <li key={i.key}>
                      <span className={cn(i.status === "FAILED" ? "text-destructive" : i.status === "WARNING" ? "text-warning" : "text-muted-foreground")}>●</span> {i.label}: {i.detail}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {!blind && current.prompt ? (
              <details className="text-xs">
                <summary className="cursor-pointer">Prompt đã gửi</summary>
                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap">{current.prompt}</pre>
              </details>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Quyết định</CardTitle>
            <CardDescription>Không có điểm AI ở giai đoạn này. “Chuyển kiểm duyệt” chỉ chọn phương án để kiểm duyệt ở bước 6; chưa phải phê duyệt cuối.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3" data-testid="candidate-actions">
            <Badge variant="outline">{CANDIDATE_STATUS_LABEL[c.status]}</Badge>
            {ACTIONS.filter((a) => a.when(c)).map((a) => (
              <ActionForm key={a.action} action={candidateActionAction.bind(null, projectId, c.id, a.action)} submitLabel={a.label} variant={a.variant} testId={`action-${a.action}`}>
                <input type="hidden" name="blind" value={blind ? "1" : "0"} />
                {a.reason ? <Input name="reason" placeholder={a.action === "SHORTLIST" ? "Lý do (không bắt buộc)" : "Lý do (bắt buộc)"} aria-label={`Lý do: ${a.label}`} /> : null}
              </ActionForm>
            ))}
            {events.length ? (
              <ul className="space-y-1 text-xs text-muted-foreground" data-testid="selection-events">
                {events.map((e) => (
                  <li key={e.id}>
                    {new Date(e.createdAt).toLocaleString("vi-VN")} · {e.action}
                    {e.reason ? `: ${e.reason}` : ""}
                    {e.blind ? " (ẩn danh)" : ""}
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
