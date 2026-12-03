import { CORE_RULES_VERSION, homiesStandard } from "@/modules/rules/core-rules";
import Link from "next/link";
import { ActionForm } from "@/components/artwork/action-form";
import { ImageViewer } from "@/components/artwork/image-viewer";
import { LoopRunner } from "@/components/quality/loop-runner";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { previewStorage } from "@/lib/storage/supabase";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";
import { VERSION_KIND_LABEL } from "@/modules/artwork/constants";
import type { ApprovedContext } from "@/modules/artwork/engine";
import { imageProviderStatuses } from "@/modules/artwork/providers/registry";
import { getImageSettings } from "@/modules/artwork/image-settings";
import type { StudioWorkspace } from "@/modules/artwork/versions";
import { getAiSettings } from "@/modules/creative/ai-settings";
import { providerStatuses } from "@/modules/creative/providers/registry";
import { buildRecommendations, compareEvaluations, criteriaOf, resultOf, reviewState } from "@/modules/quality/analysis";
import {
  COLLECTION_CHECKS,
  EVALUATION_MODE_LABEL,
  FOUNDER_DECISION_LABEL,
  HUMAN_CHECK_LABEL,
  METHOD_LABEL,
  POSITIVE_SIGNALS,
  POSITIVE_SIGNAL_LABEL,
  PROVIDER_KIND_LABEL,
  QC_STATUS_LABEL,
  REVIEW_STATE_LABEL,
  SEVERITY_LABEL,
  type HumanCheckKey,
  type QcStatus,
} from "@/modules/quality/constants";
import { estimateEvaluation, manualEvaluationPackage } from "@/modules/quality/evaluate";
import { loopSummary } from "@/modules/quality/loop";
import { approvalGate, collectionStatus, getQualityWorkspace, meetsGoldenSuggestion, thumbnailPreviews } from "@/modules/quality/review";
import { getQualitySettings } from "@/modules/quality/settings";
import type { QcItem } from "@/modules/quality/technical-qc";
import { diffText } from "@/modules/quality/text-check";
import { refineAction } from "../actions";
import {
  adjudicationAction,
  advanceLoopAction,
  aiEvaluationAction,
  approveAction,
  cancelLoopAction,
  collectionAction,
  founderEvaluationAction,
  goldenAction,
  humanCheckAction,
  manualEvaluationAction,
  pairwiseAction,
  revokeAction,
  startLoopAction,
  technicalQcAction,
} from "../quality-actions";

type Search = { qv?: string; doclap?: string; hienai?: string; cap?: string; vs?: string; golden?: string; thucong?: string };
type Version = Tables<"ArtworkVersion">;
type AiEval = Tables<"ArtworkAiEvaluation">;

const QC_VARIANT: Record<QcStatus, "success" | "warning" | "destructive" | "outline" | "gold"> = { PASS: "success", WARNING: "warning", FAIL: "destructive", NOT_CHECKED: "outline", REQUIRES_HUMAN_REVIEW: "gold" };

export async function StepQuality({
  client,
  ctx,
  plan,
  ws,
  urls,
  search,
  requestKey,
  href,
}: {
  client: HomiesClient;
  ctx: ApprovedContext;
  plan: Tables<"ArtworkPlan">;
  ws: StudioWorkspace;
  urls: Record<string, string>;
  search: Search;
  requestKey: string;
  href: (q: Record<string, string | number | undefined>) => string;
}) {
  const projectId = ctx.project.id;
  const [qws, settings, aiSettings, imageSettings] = await Promise.all([getQualityWorkspace(client, projectId), getQualitySettings(client), getAiSettings(client), getImageSettings(client)]);
  const candidates = ws.candidates.filter((c) => c.artworkPlanId === plan.id && !["REJECTED", "ARCHIVED"].includes(c.status));
  const planVersions = ws.versions.filter((v) => v.artworkPlanId === plan.id);
  if (!candidates.length) {
    return (
      <Alert>
        Chưa có phương án cho {plan.designCode}. Tạo hoặc tải ảnh ở <Link className="underline" href={href({ buoc: 4 })}>bước 4</Link>.
      </Alert>
    );
  }
  const defaultCandidate = candidates.find((c) => c.status === "SELECTED_FOR_REVIEW") ?? candidates.find((c) => c.status === "SHORTLISTED") ?? candidates[0]!;
  const version: Version = planVersions.find((v) => v.id === search.qv) ?? planVersions.find((v) => v.id === defaultCandidate.currentVersionId) ?? planVersions[0]!;
  const candidate = ws.candidates.find((c) => c.id === version.candidateId)!;
  const independent = search.doclap === "1";
  const founderEvals = qws.founder.filter((f) => f.versionId === version.id);
  // AI scores are hidden by default until the founder has assessed this version (independent assessment).
  const showAi = search.hienai === "1" || (!independent && founderEvals.length > 0);
  const report = qws.reports.find((r) => r.versionId === version.id) ?? null;
  const items = (report?.checks as unknown as QcItem[]) ?? [];
  const evals = qws.ai.filter((e) => e.versionId === version.id);
  const latestHuman = (k: HumanCheckKey) => qws.human.find((h) => h.versionId === version.id && h.checkKey === k) ?? null;
  const approval = qws.approvals.find((a) => a.versionId === version.id && a.status === "ACTIVE") ?? null;
  const planApproval = qws.approvals.find((a) => a.artworkPlanId === plan.id && a.status === "ACTIVE") ?? null;
  const gate = await approvalGate(client, version.id);
  // Core Rules V3.0: HM-R05 (hard rule) from existing QC + human checks, no AI call.
  const standard = homiesStandard(report ? items : null, { exactText: latestHuman("EXACT_TEXT"), signature: latestHuman("SIGNATURE"), visual: latestHuman("VISUAL_DEFECTS") });
  const state = reviewState({ candidateStatus: candidate.status, qcStatus: (report?.status as QcStatus) ?? null, founder: founderEvals[0] ?? null, approved: Boolean(approval), gateEligible: gate.eligible });
  const recs = buildRecommendations({ qcItems: items, evaluations: evals, textMethod: report?.textMethod === "TEXT_LAYER" ? "TEXT_LAYER" : "AI_TEXT", humanTextFailed: latestHuman("EXACT_TEXT")?.status === "FAIL" });
  const thumbs = await thumbnailPreviews(client, version.previewKey, settings.thumbnailSizes);
  const label = (v: Version) => {
    const c = ws.candidates.find((x) => x.id === v.candidateId)!;
    return independent ? `Phương án #${candidates.indexOf(c) + 1} · v${v.versionNumber}` : `${c.code} · v${v.versionNumber}`;
  };

  // Golden Reference of the same product line (calibration only).
  const { data: goldens } = await client
    .from("ReferenceArtwork")
    .select("id, title, goldenCode, previewKey, imageStatus, productLine:ProductLine!inner(code)")
    .eq("classification", "GOLDEN_REFERENCE")
    .eq("productLine.code", ctx.project.productLine.code)
    .order("createdAt");
  const golden = (goldens ?? [])[0] ?? null;
  const goldenUrl = golden?.previewKey ? ((await previewStorage(client).signedUrls([golden.previewKey], 1800))[golden.previewKey] ?? null) : null;

  const visionStatus = providerStatuses(aiSettings).filter((p) => p.id === "OPENAI" || p.id === "GEMINI");
  const estimates = await Promise.all(visionStatus.filter((p) => p.ready).map((p) => estimateEvaluation(client, version.id, p.id as "OPENAI" | "GEMINI").then((e) => ({ id: p.id, cost: e.costVnd })).catch(() => ({ id: p.id, cost: null }))));
  const manual = search.thucong === "1" ? await manualEvaluationPackage(client, version.id).catch(() => null) : null;
  const pairB = planVersions.find((v) => v.id === search.cap && v.id !== version.id) ?? null;
  const before = planVersions.find((v) => v.id === search.vs) ?? null;
  const crossGroups = [...new Set(evals.filter((e) => e.crossCheckKey && e.mode === "PREMIUM").map((e) => e.crossCheckKey!))]
    .map((k) => evals.filter((e) => e.crossCheckKey === k && e.mode === "PREMIUM" && e.status === "COMPLETED"))
    .filter((g) => g.length === 2);
  const runningLoop = qws.loops.find((l) => l.candidateId === candidate.id && l.status === "RUNNING") ?? null;
  const keep = { qv: version.id, doclap: search.doclap, hienai: search.hienai };
  const imgProviders = imageProviderStatuses(imageSettings).filter((p) => p.id !== "MANUAL");

  return (
    <div className="grid gap-6 xl:grid-cols-[260px_1fr_420px]" data-testid="quality-workspace">
      {/* LEFT: project, brief, references, candidate/version selection */}
      <aside className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">{plan.designCode}</CardTitle>
            <CardDescription>Brief v{ctx.brief.version} đã duyệt · {Number(plan.widthCm)}×{Number(plan.heightCm)} cm · {plan.aspectRatio}</CardDescription>
          </CardHeader>
          <CardContent className="text-xs">
            Chữ yêu cầu: <strong data-testid="expected-text">«{plan.exactText}»</strong>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Golden Reference</CardTitle>
            <CardDescription>Chỉ để tham khảo; không thưởng điểm cho việc sao chép.</CardDescription>
          </CardHeader>
          <CardContent className="text-xs">
            {golden ? (
              <>
                <p className="mb-1 font-medium">{golden.goldenCode} · {golden.title}</p>
                {goldenUrl ? <Link className="underline" href={href({ ...keep, golden: search.golden === "1" ? undefined : "1" })}>{search.golden === "1" ? "Ẩn so sánh" : "So sánh cạnh nhau"}</Link> : <p className="text-muted-foreground">Chưa có ảnh (AWAITING_UPLOAD): không có ảnh để so sánh.</p>}
              </>
            ) : (
              <p className="text-muted-foreground">Chưa có Golden Reference cho dòng sản phẩm này.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Phương án & phiên bản</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2 text-xs" data-testid="qc-version-list">
              {candidates.map((c) =>
                planVersions
                  .filter((v) => v.candidateId === c.id)
                  .sort((a, b) => b.versionNumber - a.versionNumber)
                  .map((v) => (
                    <li key={v.id}>
                      <Link href={href({ ...keep, qv: v.id, cap: undefined, vs: undefined })} className={cn("block rounded-md border px-2 py-1", v.id === version.id ? "border-primary bg-primary/5" : "hover:bg-muted")}>
                        {label(v)} {qws.approvals.some((a) => a.versionId === v.id && a.status === "ACTIVE") ? "✓ đã duyệt" : ""}
                        <span className="block text-muted-foreground">{VERSION_KIND_LABEL[v.kind]}</span>
                      </Link>
                    </li>
                  )),
              )}
            </ul>
            <div className="mt-3 flex flex-col gap-1 text-xs">
              <Link className="underline" href={href({ ...keep, doclap: independent ? undefined : "1", hienai: undefined })} data-testid="independent-toggle">
                {independent ? "Tắt chế độ đánh giá độc lập" : "Bật chế độ đánh giá độc lập (ẩn nhà cung cấp và điểm AI)"}
              </Link>
            </div>
          </CardContent>
        </Card>
      </aside>

      {/* CENTER: large preview, golden / before-after / pairwise comparison, thumbnails */}
      <section className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base" data-testid="qc-title">{label(version)}</CardTitle>
              <Badge variant={state === "APPROVED" ? "success" : state === "NEEDS_REFINEMENT" || state === "REJECTED" ? "destructive" : "outline"} data-testid="review-state">
                {REVIEW_STATE_LABEL[state]}
              </Badge>
              <span className="text-xs text-muted-foreground">SHA-256 {version.sha256.slice(0, 12)}…</span>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {search.golden === "1" && goldenUrl ? (
              <div className="grid gap-3 md:grid-cols-2">
                <ImageViewer src={urls[version.previewKey] ?? null} alt={label(version)} />
                <ImageViewer src={goldenUrl} alt={golden?.title ?? "Golden"} />
              </div>
            ) : before ? (
              <div className="grid gap-3 md:grid-cols-2" data-testid="qc-before-after">
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">Trước: {label(before)}</p>
                  <ImageViewer src={urls[before.previewKey] ?? null} alt="Trước" />
                </div>
                <div>
                  <p className="mb-1 text-xs text-muted-foreground">Sau: {label(version)}</p>
                  <ImageViewer src={urls[version.previewKey] ?? null} alt="Sau" />
                </div>
              </div>
            ) : (
              <ImageViewer src={urls[version.previewKey] ?? null} alt={label(version)} testId="qc-preview" />
            )}
            <div className="flex flex-wrap gap-3 text-xs">
              {version.parentVersionId ? <Link className="underline" href={href({ ...keep, vs: before ? undefined : version.parentVersionId })}>{before ? "Bỏ so sánh trước/sau" : "So sánh với phiên bản trước"}</Link> : null}
              <a className="underline" href={`/studio/${projectId}/tai-xuong?v=${version.id}`}>Tải bản gốc</a>
              <Link className="underline" href={href({ buoc: 5, c: candidate.id })}>Chỉnh sửa Artwork (bước 5)</Link>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Xem thử dạng thu nhỏ</CardTitle>
            <CardDescription>Ảnh thật thu nhỏ để xem ấn tượng đầu tiên, độ dễ đọc, tiêu điểm và tương phản. Không dự đoán tỉ lệ nhấp.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-4" data-testid="thumbnail-preview">
            {thumbs.map((t) => (
              <figure key={t.width} className="text-center text-xs text-muted-foreground">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.url} alt={`${t.width}px`} width={t.width} className="rounded border" />
                <figcaption>{t.width}px</figcaption>
              </figure>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">So sánh cặp (ẩn danh)</CardTitle>
            <CardDescription>Chọn phiên bản B rồi ghi lựa chọn và lý do. Tên nhà cung cấp và điểm AI được ẩn.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2 text-xs">
              {planVersions.filter((v) => v.id !== version.id).map((v, i) => (
                <Link key={v.id} className={cn("rounded border px-2 py-1", pairB?.id === v.id ? "border-primary" : "hover:bg-muted")} href={href({ ...keep, cap: v.id })}>
                  B{i + 1}
                </Link>
              ))}
            </div>
            {pairB ? (
              <>
                <div className="grid gap-3 md:grid-cols-2" data-testid="pairwise">
                  <div>
                    <p className="mb-1 text-xs font-semibold">A</p>
                    <ImageViewer src={urls[version.previewKey] ?? null} alt="A" />
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold">B</p>
                    <ImageViewer src={urls[pairB.previewKey] ?? null} alt="B" />
                  </div>
                </div>
                <ActionForm action={pairwiseAction.bind(null, projectId, version.id, pairB.id, true)} submitLabel="Ghi lựa chọn" testId="pairwise-form">
                  <Select name="preference" defaultValue="" aria-label="Lựa chọn">
                    <option value="" disabled>
                      Chọn…
                    </option>
                    <option value="A">Thích A hơn</option>
                    <option value="B">Thích B hơn</option>
                    <option value="BOTH">Cả hai đều được</option>
                    <option value="NEITHER">Không cái nào đạt</option>
                  </Select>
                  <Textarea name="reason" rows={2} placeholder="Lý do" aria-label="Lý do lựa chọn" />
                </ActionForm>
              </>
            ) : null}
          </CardContent>
        </Card>

        {recs.length ? (
          <Card data-testid="recommendations">
            <CardHeader>
              <CardTitle className="text-sm">Đề xuất chỉnh sửa</CardTitle>
              <CardDescription>Sửa chữ / chữ ký / khung bằng công cụ chính xác trước; AI chỉ dùng cho chỉnh sửa nghệ thuật. Không tự áp dụng.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-xs">
              {recs.map((r, i) => (
                <div key={i} className="rounded-md border p-3">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge variant={r.severity === "BLOCKING" || r.severity === "HIGH" ? "destructive" : "outline"}>{SEVERITY_LABEL[r.severity]}</Badge>
                    <strong>{r.weakness}</strong>
                    <Badge variant="outline">{METHOD_LABEL[r.method]}</Badge>
                    {showAi && r.source ? <span className="text-muted-foreground">{r.source}</span> : null}
                  </div>
                  <p>Bằng chứng: {r.evidence || "—"}</p>
                  <p>Cách sửa: {r.correction}</p>
                  {r.keepUnchanged.length ? <p>Giữ nguyên: {r.keepUnchanged.join(", ")}</p> : null}
                  {r.relevantRuleCode ? <p>Quy tắc: {r.relevantRuleCode}</p> : null}
                  <p className="text-muted-foreground">Lợi ích: {r.expectedBenefit} · Rủi ro: {r.risk}</p>
                  {r.method === "IMAGE_EDIT" && !planApproval ? (
                    <ActionForm action={refineAction.bind(null, projectId, plan.id, version.id)} submitLabel="Chỉnh sửa bằng AI theo đề xuất" variant="outline" className="mt-2 flex flex-col gap-2">
                      <input type="hidden" name="requestKey" value={`${requestKey}-r${i}`} />
                      <input type="hidden" name="instructions" value={`${r.correction}${r.keepUnchanged.length ? ` Giữ nguyên: ${r.keepUnchanged.join(", ")}.` : ""}`} />
                      <Select name="provider" aria-label="Nhà cung cấp chỉnh sửa" defaultValue="MOCK">
                        {imgProviders.map((p) => (
                          <option key={p.id} value={p.id} disabled={!p.ready || !p.edit}>
                            {p.label}
                          </option>
                        ))}
                      </Select>
                      <label className="flex gap-2">
                        <input type="checkbox" name="confirmPaid" /> Đồng ý chi phí (nếu dùng API có phí)
                      </label>
                      <label className="flex gap-2">
                        <input type="checkbox" name="acknowledgeRatio" /> Nếu sai tỉ lệ, tôi sẽ cắt/thêm viền sau
                      </label>
                    </ActionForm>
                  ) : r.method !== "NO_CHANGE" ? (
                    <Link className="mt-2 inline-block underline" href={href({ buoc: 5, c: candidate.id })}>
                      Mở công cụ ở bước 5
                    </Link>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </section>

      {/* RIGHT: QC, AI, disagreement, founder evaluation, approval */}
      <aside className="flex flex-col gap-4">
        <Card data-testid="qc-checklist">
          <CardHeader>
            <CardTitle className="text-sm">Kiểm tra kỹ thuật</CardTitle>
            <CardDescription>{report ? `Lần chạy: ${new Date(report.createdAt).toLocaleString("vi-VN")} · ${QC_STATUS_LABEL[report.status as QcStatus]}` : "Chưa chạy cho phiên bản này. Kết quả không được chuyển từ phiên bản khác."}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <ActionForm action={technicalQcAction.bind(null, projectId, version.id)} submitLabel="Kiểm tra kỹ thuật" testId="qc-run" />
            <ul className="flex flex-col gap-1 text-xs">
              {items.map((it) => (
                <li key={it.key} className="flex flex-col rounded border px-2 py-1" data-testid={`qc-${it.key}`}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-medium">{it.label}</span>
                    <Badge variant={QC_VARIANT[it.status]}>{QC_STATUS_LABEL[it.status]}</Badge>
                  </span>
                  <span className="text-muted-foreground">{it.detail}</span>
                  {it.expected || it.actual ? <span className="text-muted-foreground">Yêu cầu: {it.expected ?? "—"} · Đo được: {it.actual ?? "—"}</span> : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card data-testid="human-checks">
          <CardHeader>
            <CardTitle className="text-sm">Kiểm tra bằng mắt (bắt buộc)</CardTitle>
            <CardDescription>AI đọc chữ không tuyệt đối; kiểm tra chính tả không đảm bảo chữ hiển thị đúng.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-xs">
            {(["EXACT_TEXT", "SIGNATURE", "VISUAL_DEFECTS"] as const).map((k) => {
              const h = latestHuman(k);
              return (
                <ActionForm key={k} action={humanCheckAction.bind(null, projectId, version.id, k)} submitLabel="Ghi nhận" variant="outline" testId={`human-${k}`} className="flex flex-col gap-1 rounded border p-2">
                  <span className="font-medium">{HUMAN_CHECK_LABEL[k]}</span>
                  {h ? <span className={h.status === "PASS" ? "text-success" : "text-destructive"}>Gần nhất: {h.status === "PASS" ? "Đạt" : `Lỗi — ${h.note}`}</span> : <span className="text-muted-foreground">Chưa kiểm tra</span>}
                  {k === "EXACT_TEXT" ? <span>Yêu cầu: «{plan.exactText}»</span> : null}
                  <Select name="status" defaultValue="PASS" aria-label="Kết quả">
                    <option value="PASS">Đạt</option>
                    <option value="FAIL">Lỗi</option>
                  </Select>
                  {k === "EXACT_TEXT" ? <Input name="observedText" placeholder="Chữ thực tế nhìn thấy (nếu sai)" aria-label="Chữ thực tế" /> : null}
                  <Input name="note" placeholder="Ghi chú (bắt buộc khi lỗi)" aria-label="Ghi chú" />
                </ActionForm>
              );
            })}
          </CardContent>
        </Card>

        <Card data-testid="ai-evaluation">
          <CardHeader>
            <CardTitle className="text-sm">AI đánh giá</CardTitle>
            <CardDescription>Đánh giá ảnh thật + brief + tham chiếu + quy tắc đã xác nhận + rubric. Điểm thương mại là tiềm năng thị giác, không phải dự đoán doanh số.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-xs">
            <ActionForm action={aiEvaluationAction.bind(null, projectId, version.id)} submitLabel="AI đánh giá" testId="ai-eval-form">
              <input type="hidden" name="requestKey" value={requestKey} />
              <Select name="mode" defaultValue={settings.evaluationMode} aria-label="Chế độ">
                <option value="STANDARD">Tiêu chuẩn (1 AI)</option>
                <option value="PREMIUM" disabled={visionStatus.some((p) => !p.ready)}>
                  Kiểm tra chéo OpenAI + Gemini{visionStatus.some((p) => !p.ready) ? " (chưa cấu hình đủ)" : ""}
                </option>
              </Select>
              <Select name="provider" defaultValue={settings.evaluationProvider === "MANUAL" ? "MOCK" : settings.evaluationProvider} aria-label="Nhà cung cấp">
                <option value="MOCK">{PROVIDER_KIND_LABEL.MOCK}</option>
                {visionStatus.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.ready}>
                    {p.label} {p.ready ? `· ~${(estimates.find((e) => e.id === p.id)?.cost ?? 0).toLocaleString("vi-VN")} VND ước tính` : `(${p.note})`}
                  </option>
                ))}
              </Select>
              <label className="flex gap-2">
                <input type="checkbox" name="confirmPaid" /> Tôi đồng ý chi phí ước tính (chỉ với OpenAI / Gemini).
              </label>
            </ActionForm>
            <Link className="underline" href={href({ ...keep, thucong: search.thucong === "1" ? undefined : "1" })}>
              {search.thucong === "1" ? "Ẩn đánh giá thủ công" : "Đánh giá thủ công (ChatGPT / Gemini, không gọi API)"}
            </Link>
            {manual ? (
              <div className="flex flex-col gap-2 rounded border p-2" data-testid="manual-eval">
                <p>1. Sao chép yêu cầu, dán vào ChatGPT / Gemini, đính kèm ẢNH artwork thật (tải bản gốc).</p>
                <Textarea readOnly rows={5} value={manual.prompt} aria-label="Yêu cầu đánh giá thủ công" />
                {manual.missingReferenceImages.length ? <p className="text-warning">Thiếu ảnh tham chiếu: {manual.missingReferenceImages.map((m) => m.title).join(", ")}</p> : null}
                <ActionForm action={manualEvaluationAction.bind(null, projectId, version.id)} submitLabel="Lưu kết quả thủ công">
                  <Textarea name="json" rows={4} placeholder="Dán JSON kết quả" aria-label="JSON kết quả" />
                  <Select name="externalSource" defaultValue="ChatGPT" aria-label="Nguồn">
                    <option>ChatGPT</option>
                    <option>Gemini</option>
                    <option>Khác</option>
                  </Select>
                  <Input name="model" placeholder="Model đã dùng (nếu biết)" aria-label="Model" />
                  <label className="flex gap-2">
                    <input type="checkbox" name="attest" /> Tôi đã đính kèm ảnh artwork thật khi đánh giá.
                  </label>
                </ActionForm>
              </div>
            ) : null}
            {evals.length && !showAi ? (
              <Alert data-testid="ai-hidden">
                Có {evals.length} đánh giá AI, đang ẩn để nhà sáng lập đánh giá độc lập.{" "}
                <Link className="underline" href={href({ ...keep, hienai: "1" })}>
                  Hiện kết quả AI
                </Link>
              </Alert>
            ) : null}
            {showAi ? evals.map((e) => <EvaluationCard key={e.id} e={e} exactText={plan.exactText} />) : null}
          </CardContent>
        </Card>

        {showAi && crossGroups.length ? (
          <Card data-testid="disagreement">
            <CardHeader>
              <CardTitle className="text-sm">Kiểm tra chéo</CardTitle>
              <CardDescription>Ngưỡng {settings.disagreementThreshold} điểm là ngưỡng vận hành, không phải độ tin cậy thống kê. Không lấy trung bình.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-xs">
              {crossGroups.map((g) => {
                const cmp = compareEvaluations(g[0]!, g[1]!, settings.disagreementThreshold);
                return (
                  <div key={g[0]!.crossCheckKey} className="rounded border p-2">
                    <p>
                      {g[0]!.provider}: {g[0]!.aestheticScore}/{g[0]!.commercialScore} · {g[1]!.provider}: {g[1]!.aestheticScore}/{g[1]!.commercialScore}
                    </p>
                    {cmp.flagged ? (
                      <Alert variant="warning" className="mt-2">
                        Bất đồng — cần nhà sáng lập xem xét: {cmp.reasons.join(" ")}
                      </Alert>
                    ) : (
                      <p className="text-success">Hai đánh giá nhất quán trong ngưỡng.</p>
                    )}
                    {cmp.flagged ? (
                      <ActionForm action={adjudicationAction.bind(null, projectId, version.id, g[0]!.crossCheckKey!)} submitLabel="Phân xử (tùy chọn, có phí)" variant="outline" className="mt-2 flex flex-col gap-2">
                        <input type="hidden" name="requestKey" value={`${requestKey}-adj`} />
                        <Select name="provider" defaultValue="OPENAI" aria-label="Nhà cung cấp phân xử">
                          {visionStatus.map((p) => (
                            <option key={p.id} value={p.id} disabled={!p.ready}>
                              {p.label}
                            </option>
                          ))}
                        </Select>
                        <label className="flex gap-2">
                          <input type="checkbox" name="confirmPaid" /> Đồng ý chi phí phân xử
                        </label>
                      </ActionForm>
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        <Card data-testid="founder-evaluation">
          <CardHeader>
            <CardTitle className="text-sm">Đánh giá chuyên gia (nhà sáng lập)</CardTitle>
            <CardDescription>Nhập điểm rõ ràng, không có giá trị mặc định. Không ghi đè điểm AI.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-xs">
            {founderEvals.map((f) => (
              <div key={f.id} className="rounded border p-2" data-testid="founder-eval-row">
                {f.aestheticScore}/{f.commercialScore} · {f.confidence} · {FOUNDER_DECISION_LABEL[f.decision as keyof typeof FOUNDER_DECISION_LABEL]} · {new Date(f.createdAt).toLocaleString("vi-VN")}
                {f.aiScoresVisible ? " · (đã xem điểm AI)" : " · (độc lập)"}
              </div>
            ))}
            <ActionForm action={founderEvaluationAction.bind(null, projectId, version.id, showAi && evals.length > 0)} submitLabel="Lưu đánh giá" testId="founder-eval-form">
              <div className="grid grid-cols-2 gap-2">
                <Input name="aestheticScore" type="number" min={0} max={100} placeholder="Thẩm mỹ 0–100" aria-label="Điểm thẩm mỹ" />
                <Input name="commercialScore" type="number" min={0} max={100} placeholder="Thương mại 0–100" aria-label="Điểm thương mại" />
              </div>
              <Select name="confidence" defaultValue="" aria-label="Độ tự tin">
                <option value="" disabled>
                  Độ tự tin…
                </option>
                <option value="LOW">Thấp</option>
                <option value="MEDIUM">Trung bình</option>
                <option value="HIGH">Cao</option>
                <option value="VERY_HIGH">Rất cao</option>
              </Select>
              <Textarea name="firstImpression" rows={2} placeholder="Ấn tượng đầu tiên" aria-label="Ấn tượng đầu tiên" />
              <fieldset className="grid grid-cols-2 gap-1">
                <legend className="mb-1">Tín hiệu tích cực</legend>
                {POSITIVE_SIGNALS.map((p) => (
                  <label key={p} className="flex gap-1">
                    <input type="checkbox" name="positiveSignals" value={p} /> {POSITIVE_SIGNAL_LABEL[p]}
                  </label>
                ))}
              </fieldset>
              <Input name="customSignals" placeholder="Tín hiệu khác (cách nhau dấu phẩy)" aria-label="Tín hiệu khác" />
              <Input name="negativeSignals" placeholder="Tín hiệu tiêu cực (cách nhau dấu phẩy)" aria-label="Tín hiệu tiêu cực" />
              <Textarea name="commercialRationale" rows={2} placeholder="Lý do thương mại" aria-label="Lý do thương mại" />
              <Textarea name="recommendations" rows={2} placeholder="Đề xuất chỉnh sửa" aria-label="Đề xuất chỉnh sửa của nhà sáng lập" />
              <Select name="decision" defaultValue="" aria-label="Quyết định">
                <option value="" disabled>
                  Quyết định…
                </option>
                {Object.entries(FOUNDER_DECISION_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
              <Textarea name="comments" rows={2} placeholder="Nhận xét thêm" aria-label="Nhận xét thêm" />
            </ActionForm>
          </CardContent>
        </Card>

        {settings.autoRefinementEnabled ? (
          <Card data-testid="quality-loop">
            <CardHeader>
              <CardTitle className="text-sm">Vòng lặp chỉnh sửa tự động (có giới hạn)</CardTitle>
              <CardDescription>Tối đa {settings.maxRefinementCycles} vòng, trần {(settings.autoLoopCostCeilingVnd ?? 0).toLocaleString("vi-VN")} VND. Dừng khi cải thiện &lt; {settings.minImprovementPoints} điểm, lỗi, kết quả chưa rõ hoặc khi bạn dừng. Không bao giờ tự phê duyệt.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-xs">
              {runningLoop ? (
                <LoopRunner advance={advanceLoopAction.bind(null, projectId, runningLoop.id)} cancel={cancelLoopAction.bind(null, projectId, runningLoop.id)} />
              ) : (
                <ActionForm action={startLoopAction.bind(null, projectId, version.id)} submitLabel="Bắt đầu vòng lặp">
                  <input type="hidden" name="requestKey" value={requestKey} />
                  <Select name="imageProvider" defaultValue="MOCK" aria-label="Nhà cung cấp ảnh">
                    {imgProviders.map((p) => (
                      <option key={p.id} value={p.id} disabled={!p.ready || !p.edit}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                  <Select name="visionProvider" defaultValue="MOCK" aria-label="Nhà cung cấp đánh giá">
                    <option value="MOCK">MOCK</option>
                    {visionStatus.map((p) => (
                      <option key={p.id} value={p.id} disabled={!p.ready}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                  <Input name="maxCycles" type="number" min={1} max={settings.maxRefinementCycles} defaultValue={1} aria-label="Số vòng" />
                  <Input name="costCeilingVnd" defaultValue={String(settings.autoLoopCostCeilingVnd ?? 0)} aria-label="Trần chi phí (VND)" />
                  <label className="flex gap-2">
                    <input type="checkbox" name="optIn" /> Tôi cho phép tự động chỉnh sửa trong giới hạn trên (có thể tính phí).
                  </label>
                </ActionForm>
              )}
              {qws.loops
                .filter((l) => l.candidateId === candidate.id)
                .slice(0, 3)
                .map((l) => (
                  <p key={l.id} className="text-muted-foreground">
                    {new Date(l.createdAt).toLocaleString("vi-VN")} · {l.status} · {loopSummary(l).length} vòng · {l.stopReason ?? ""}
                  </p>
                ))}
            </CardContent>
          </Card>
        ) : null}

        <Card data-testid="approval">
          <CardHeader>
            <CardTitle className="text-sm">Duyệt Master Artwork</CardTitle>
            <CardDescription>Phê duyệt áp dụng cho đúng phiên bản này (SHA-256). Kiểm tra in thực tế luôn ở trạng thái PENDING.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-xs">
            {approval ? (
              <>
                <Alert variant="success" data-testid="approved">
                  Đã phê duyệt {new Date(approval.approvedAt).toLocaleString("vi-VN")}
                  {approval.overrideReason ? ` · Lý do vượt mục tiêu: ${approval.overrideReason}` : ""} · In thực tế: {approval.printValidation}
                </Alert>
                <ActionForm action={revokeAction.bind(null, projectId, approval.id)} submitLabel="Thu hồi phê duyệt" variant="destructive" confirmText="Thu hồi phê duyệt phiên bản này?">
                  <Input name="reason" placeholder="Lý do thu hồi (bắt buộc)" aria-label="Lý do thu hồi" />
                </ActionForm>
                {qws.golden.some((g) => g.versionId === version.id) ? (
                  <Alert>Đã là Golden Reference.</Alert>
                ) : (
                  <ActionForm action={goldenAction.bind(null, projectId, version.id)} submitLabel="Nâng lên Golden Reference" variant="outline" testId="golden-form">
                    {founderEvals[0] ? (
                      <p className={meetsGoldenSuggestion(founderEvals[0], settings.goldenSuggestion) ? "text-success" : "text-warning"}>
                        Gợi ý (không bắt buộc): thẩm mỹ ≥ {settings.goldenSuggestion.aesthetic}, thương mại ≥ {settings.goldenSuggestion.commercial}, tự tin ≥ {settings.goldenSuggestion.minConfidence}:{" "}
                        {meetsGoldenSuggestion(founderEvals[0], settings.goldenSuggestion) ? "đạt" : "chưa đạt"}.
                      </p>
                    ) : null}
                    <Input name="title" placeholder="Tên tham chiếu" aria-label="Tên tham chiếu" />
                    <Input name="style" placeholder="Phong cách" aria-label="Phong cách" />
                    <Textarea name="reason" rows={2} placeholder="Lý do nâng cấp" aria-label="Lý do nâng cấp" />
                    <label className="flex gap-2">
                      <input type="checkbox" name="confirm" /> Tôi xác nhận dùng artwork này làm Golden Reference.
                    </label>
                  </ActionForm>
                )}
              </>
            ) : (
              <>
                <div className="mb-3 rounded border border-border p-2 text-xs" data-testid="homies-standard">
                  <p className="mb-1 font-medium">
                    HM-R05 Tiêu chuẩn HOMIES (HARD_RULE, Core Rules {CORE_RULES_VERSION}):{" "}
                    <span className={standard.status === "PASS" ? "text-success" : standard.status === "FAIL" ? "text-destructive" : "text-warning"} data-testid="homies-standard-status">
                      {standard.status === "PASS" ? "Đạt" : standard.status === "FAIL" ? "Không đạt" : "Cần xác nhận"}
                    </span>
                  </p>
                  <ul className="space-y-0.5">
                    {standard.items.map((i) => (
                      <li key={i.key}>
                        {i.status === "PASS" ? "✓" : i.status === "FAIL" ? "✗" : "…"} {i.label}: <span className="text-muted-foreground">{i.detail}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-muted-foreground">Kiểm tra từ dữ liệu kỹ thuật và xác nhận bằng mắt có sẵn, không gọi AI. Điều kiện duyệt (gate) vẫn bắt buộc các mục này.</p>
                </div>
                {gate.blockers.length ? (
                  <ul className="list-disc space-y-1 pl-4 text-destructive" data-testid="gate-blockers">
                    {gate.blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-success" data-testid="gate-ok">Đủ điều kiện kỹ thuật và kiểm duyệt.</p>
                )}
                {planApproval && planApproval.versionId !== version.id ? <Alert variant="warning">Artwork này đã có phiên bản khác được phê duyệt. Thu hồi phê duyệt đó trước.</Alert> : null}
                {gate.eligible && !planApproval ? (
                  <ActionForm action={approveAction.bind(null, projectId, version.id)} submitLabel="Duyệt Master Artwork" testId="approve-form">
                    <input type="hidden" name="requestKey" value={requestKey} />
                    {gate.needsOverride ? (
                      <>
                        <Alert variant="warning">{gate.overrideReasons.join(" ")} Bạn vẫn có thể phê duyệt nếu ghi lý do.</Alert>
                        <Input name="overrideReason" placeholder="Lý do phê duyệt dưới mục tiêu" aria-label="Lý do vượt mục tiêu" />
                      </>
                    ) : null}
                    <Textarea name="notes" rows={2} placeholder="Ghi chú phê duyệt" aria-label="Ghi chú phê duyệt" />
                    <label className="flex gap-2">
                      <input type="checkbox" name="confirm" /> Tôi phê duyệt đúng phiên bản {label(version)}.
                    </label>
                  </ActionForm>
                ) : null}
              </>
            )}
          </CardContent>
        </Card>

        {ctx.plans.length > 1 ? <CollectionPanel projectId={projectId} ctx={ctx} approvals={qws.approvals} collections={qws.collections} requestKey={requestKey} /> : null}
      </aside>
    </div>
  );
}

function EvaluationCard({ e, exactText }: { e: AiEval; exactText: string }) {
  const r = resultOf(e) as ReturnType<typeof resultOf> & {
    textCheck?: { detectedText: string; confidence: string; readability: string };
    brandCheck?: { homiesTextVisible: boolean; duplicateSignature: boolean; unexpectedSlogan: boolean; unauthorizedWatermark: boolean; notes: string };
    limitations?: string[];
    tooCloseToReference?: boolean;
    rubricStatus?: string | null;
  };
  const kc = e.knowledgeContext as { references?: { title: string; imageProvided: boolean }[]; missingReferenceImages?: { title: string }[] };
  const diff = r.textCheck?.detectedText ? diffText(exactText, r.textCheck.detectedText) : null;
  return (
    <div className="flex flex-col gap-1 rounded border p-2" data-testid="ai-eval-card">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={e.provider === "MOCK" ? "warning" : e.provider === "MANUAL" ? "outline" : "success"}>{PROVIDER_KIND_LABEL[e.provider]}</Badge>
        <span>{e.model}</span>
        <span className="text-muted-foreground">{EVALUATION_MODE_LABEL[e.mode]}</span>
      </div>
      {e.status === "INCOMPLETE" ? (
        <p className="text-destructive">CHƯA HOÀN TẤT: {e.incompleteReason}</p>
      ) : (
        <>
          <p className="text-sm">
            Thẩm mỹ <strong>{e.aestheticScore}</strong> · Thương mại <strong>{e.commercialScore}</strong> · Tự tin {e.confidence}
            {e.rubricTotal !== null ? ` · Rubric ${e.rubricVersion} (${r.rubricStatus === "ACTIVE" ? "đã duyệt" : "DRAFT"}): ${e.rubricTotal}/100` : " · Không có rubric"}
          </p>
          {criteriaOf(e).length ? (
            <ul className="grid grid-cols-2 gap-x-2">
              {criteriaOf(e).map((c) => (
                <li key={c.key}>
                  {c.label || c.key}: {c.score}/{c.max}
                </li>
              ))}
            </ul>
          ) : null}
          {r.strengths?.length ? <p>Điểm mạnh: {r.strengths.join("; ")}</p> : null}
          {r.weaknesses?.length ? <p>Điểm yếu: {r.weaknesses.join("; ")}</p> : null}
          {r.technicalIssues?.length ? <p className="text-destructive">Lỗi kỹ thuật: {r.technicalIssues.map((t) => `${t.issue} (${SEVERITY_LABEL[t.severity]})`).join("; ")}</p> : null}
          {r.textCheck ? (
            <p>
              Chữ AI đọc được: «{r.textCheck.detectedText || "—"}» (tự tin {r.textCheck.confidence}){diff ? (diff.matches ? " — khớp chuỗi (vẫn cần xác nhận bằng mắt)" : ` — KHÁC: thiếu ${diff.missing.join("") || "0"}, sai dấu ${diff.wrongDiacritics.map((d) => `${d.expected}→${d.actual}`).join(" ") || "0"}, sai chữ ${diff.wrongCharacters.map((d) => `${d.expected}→${d.actual}`).join(" ") || "0"}`) : ""}
            </p>
          ) : null}
          {r.brandCheck ? <p>HOMIES: {r.brandCheck.homiesTextVisible ? "thấy" : "không thấy"}{r.brandCheck.duplicateSignature ? " · LẶP" : ""}{r.brandCheck.unexpectedSlogan ? " · có slogan lạ" : ""}{r.brandCheck.unauthorizedWatermark ? " · có watermark" : ""}</p> : null}
          {r.tooCloseToReference ? <p className="text-warning">AI nhận thấy giống tham chiếu quá mức.</p> : null}
          {r.limitations?.length ? <p className="text-muted-foreground">Giới hạn: {r.limitations.join("; ")}</p> : null}
        </>
      )}
      <p className="text-muted-foreground">
        Ngữ cảnh: {kc.references?.length ?? 0} tham chiếu ({kc.references?.filter((x) => x.imageProvided).length ?? 0} ảnh gửi kèm)
        {kc.missingReferenceImages?.length ? ` · thiếu ảnh: ${kc.missingReferenceImages.map((m) => m.title).join(", ")}` : ""}
      </p>
    </div>
  );
}

function CollectionPanel({ projectId, ctx, approvals, collections, requestKey }: { projectId: string; ctx: ApprovedContext; approvals: Tables<"ArtworkApproval">[]; collections: Tables<"CollectionApproval">[]; requestKey: string }) {
  const st = collectionStatus(ctx.plans, approvals);
  const active = collections.find((c) => c.status === "ACTIVE" && c.briefId === ctx.brief.id);
  return (
    <Card data-testid="collection-qc">
      <CardHeader>
        <CardTitle className="text-sm">Kiểm duyệt bộ sưu tập</CardTitle>
        <CardDescription>Mỗi artwork được kiểm tra và phê duyệt riêng; bộ chỉ được duyệt khi đủ {st.total}/{st.total}.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-xs">
        <ul>
          {st.rows.map((r) => (
            <li key={r.plan.id}>
              {r.plan.designCode} «{r.plan.exactText}»: {r.approval ? "đã phê duyệt" : <span className="text-destructive">chưa phê duyệt</span>}
            </li>
          ))}
        </ul>
        {active ? (
          <Alert variant="success">Bộ sưu tập đã được phê duyệt.</Alert>
        ) : st.complete ? (
          <ActionForm action={collectionAction.bind(null, projectId, ctx.brief.id)} submitLabel="Phê duyệt bộ sưu tập" testId="collection-form">
            <input type="hidden" name="requestKey" value={`${requestKey}-col`} />
            {COLLECTION_CHECKS.map((c) => (
              <label key={c.key} className="flex gap-2">
                <input type="checkbox" name={`c_${c.key}`} /> {c.label}
              </label>
            ))}
            <Textarea name="notes" rows={2} placeholder="Ghi chú" aria-label="Ghi chú bộ sưu tập" />
          </ActionForm>
        ) : (
          <Alert variant="warning">Bộ sưu tập chưa đầy đủ: {st.approved}/{st.total} artwork đã phê duyệt.</Alert>
        )}
      </CardContent>
    </Card>
  );
}
