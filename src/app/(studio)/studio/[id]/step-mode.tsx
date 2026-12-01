import Link from "next/link";
import { ActionForm } from "@/components/artwork/action-form";
import { CopyButton } from "@/components/copy-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/form-controls";
import { referenceStorage } from "@/lib/storage/supabase";
import type { HomiesClient, Tables } from "@/lib/supabase/types";
import { estimateGeneration, type ApprovedContext, type ConfirmationSnapshot, type GenerationMode, type ProviderCounts } from "@/modules/artwork/engine";
import type { ImageSettings } from "@/modules/artwork/image-settings";
import { finalImagePrompt } from "@/modules/artwork/prompt";
import { imageProviderStatuses } from "@/modules/artwork/providers/registry";
import { mb, type StorageUsage } from "@/modules/artwork/storage";
import type { StudioWorkspace } from "@/modules/artwork/versions";
import { DomainError } from "@/modules/knowledge/errors";
import { createJobAction, importManualAction } from "../actions";

type Search = { mode?: string; openai?: string; gemini?: string; provider?: string; count?: string };
const clamp = (v: string | undefined, d: number) => Math.min(6, Math.max(0, Number.isFinite(Number(v)) && v !== undefined ? Number(v) : d));

export async function StepMode({
  client,
  ctx,
  plan,
  ws,
  settings,
  search,
  requestKey,
  storage,
}: {
  client: HomiesClient;
  ctx: ApprovedContext;
  plan: Tables<"ArtworkPlan">;
  ws: StudioWorkspace;
  settings: ImageSettings;
  search: Search;
  requestKey: string;
  storage: StorageUsage;
}) {
  const conf = ws.confirmations.find((c) => c.artworkPlanId === plan.id && c.briefId === ctx.brief.id);
  if (!conf) return <Alert variant="warning">Hãy xác nhận yêu cầu cho {plan.designCode} ở bước 2 trước.</Alert>;
  const snap = conf.snapshot as unknown as ConfirmationSnapshot;
  const mode = (["MANUAL", "SINGLE", "PREMIUM"].includes(search.mode ?? "") ? search.mode : "MANUAL") as "MANUAL" | GenerationMode;
  const statuses = imageProviderStatuses(settings);
  const status = (id: string) => statuses.find((s) => s.id === id)!;
  const base = `/studio/${ctx.project.id}?tp=${plan.id}&buoc=3`;

  let counts: ProviderCounts = {};
  if (mode === "SINGLE") {
    const provider = (["OPENAI", "GEMINI", "MOCK"].includes(search.provider ?? "") ? search.provider : "MOCK") as "OPENAI" | "GEMINI" | "MOCK";
    counts = { [provider]: clamp(search.count, 3) || 3 };
  } else if (mode === "PREMIUM") {
    counts = { OPENAI: clamp(search.openai, 2) || 2, GEMINI: clamp(search.gemini, 2) || 2 };
  }
  let estimate: Awaited<ReturnType<typeof estimateGeneration>> | null = null;
  let estimateError: string | null = null;
  if (mode !== "MANUAL") {
    try {
      estimate = await estimateGeneration(client, { confirmationId: conf.id, mode, counts });
    } catch (e) {
      if (e instanceof DomainError) estimateError = e.message;
      else throw e;
    }
  }

  // Manual export: the approved prompt for ChatGPT / Gemini with the same typography rules.
  const manualPrompt = (target: "MANUAL_CHATGPT" | "MANUAL_GEMINI") =>
    finalImagePrompt(snap.prompts[target] ?? "", {
      typographyMode: snap.typographyMode,
      exactText: snap.exactText,
      references: [...snap.references.map((r) => ({ kind: "reference" as const, label: r.title })), ...snap.referenceVersions.map((v) => ({ kind: "collection" as const, label: `Artwork ${v.code}` }))],
      notes: snap.notes,
    });
  let refDownloads: { title: string; url: string | null }[] = [];
  if (mode === "MANUAL" && snap.references.length) {
    const rows = (await client.from("ReferenceArtwork").select("id, title, storageKey").in("id", snap.references.map((r) => r.id))).data ?? [];
    refDownloads = await Promise.all(
      rows.map(async (r) => ({ title: r.title, url: r.storageKey ? ((await referenceStorage(client).signedUrls([r.storageKey], 600, { download: `${r.title}.${r.storageKey.split(".").pop()}` }))[r.storageKey] ?? null) : null })),
    );
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[340px_1fr]">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Chế độ tạo</CardTitle>
          <CardDescription>
            {plan.designCode} · «{snap.exactText}» · {snap.aspectRatio}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {[
            { m: "MANUAL", label: "A — Thủ công (ChatGPT / Gemini)", note: "Không gọi API" },
            { m: "SINGLE", label: "B — Một nhà cung cấp", note: "Mặc định 3 phương án" },
            { m: "PREMIUM", label: "C — Premium: OpenAI + Gemini", note: "Mặc định 2 + 2" },
          ].map((o) => (
            <Link key={o.m} href={`${base}&mode=${o.m}`} className={`rounded-md border px-3 py-2 text-sm ${mode === o.m ? "border-primary bg-primary/5" : "hover:bg-muted"}`} data-testid={`mode-${o.m}`}>
              <span className="block font-medium">{o.label}</span>
              <span className="text-xs text-muted-foreground">{o.note}</span>
            </Link>
          ))}
          {mode === "SINGLE" ? (
            <form method="get" action={`/studio/${ctx.project.id}`} className="mt-2 flex flex-col gap-2 text-sm" data-testid="single-form">
              <input type="hidden" name="tp" value={plan.id} />
              <input type="hidden" name="buoc" value="3" />
              <input type="hidden" name="mode" value="SINGLE" />
              {(["OPENAI", "GEMINI", "MOCK"] as const).map((id) => (
                <label key={id} className="flex items-center gap-2">
                  <input type="radio" name="provider" value={id} defaultChecked={Boolean(counts[id])} />
                  {status(id).label}
                  {!status(id).ready ? <Badge variant="warning">chưa sẵn sàng</Badge> : null}
                </label>
              ))}
              <label className="flex items-center gap-2">
                Số phương án
                <Input type="number" name="count" min={1} max={6} defaultValue={Object.values(counts)[0] ?? 3} className="w-20" />
              </label>
              <Button type="submit" size="sm" variant="outline">
                Cập nhật ước tính
              </Button>
            </form>
          ) : null}
          {mode === "PREMIUM" ? (
            <form method="get" action={`/studio/${ctx.project.id}`} className="mt-2 flex flex-col gap-2 text-sm">
              <input type="hidden" name="tp" value={plan.id} />
              <input type="hidden" name="buoc" value="3" />
              <input type="hidden" name="mode" value="PREMIUM" />
              <label className="flex items-center gap-2">
                OpenAI <Input type="number" name="openai" min={1} max={3} defaultValue={counts.OPENAI ?? 2} className="w-20" />
              </label>
              <label className="flex items-center gap-2">
                Gemini <Input type="number" name="gemini" min={1} max={3} defaultValue={counts.GEMINI ?? 2} className="w-20" />
              </label>
              <Button type="submit" size="sm" variant="outline">
                Cập nhật ước tính
              </Button>
              <p className="text-xs text-muted-foreground">Cả hai nhận cùng yêu cầu sáng tạo. Không đảm bảo bên nào đẹp hơn.</p>
            </form>
          ) : null}
          <p className="mt-2 text-xs text-muted-foreground">
            Lưu trữ: {mb(storage.usedBytes)} / {mb(storage.quotaBytes)} ({storage.percent.toFixed(0)}%)
          </p>
        </CardContent>
      </Card>

      {mode === "MANUAL" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Thủ công: tạo bên ngoài rồi tải ảnh lên</CardTitle>
            <CardDescription>Không gọi API (chi phí API ghi 0 VND; chi phí thuê bao ChatGPT/Gemini và công sức không được tính ở đây).</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 lg:grid-cols-2">
            <div className="flex flex-col gap-3 text-sm">
              <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>Sao chép prompt và dán vào ChatGPT hoặc Gemini.</li>
                <li>Đính kèm ảnh tham chiếu (nếu có) bên dưới.</li>
                <li>Kiểm tra chữ «{snap.exactText}» trong ảnh kết quả.</li>
                <li>Tải ảnh gốc lên (có thể nhiều ảnh, mỗi ảnh là một phương án).</li>
              </ol>
              <div className="flex flex-wrap gap-2">
                <CopyButton text={manualPrompt("MANUAL_CHATGPT")} label="Sao chép prompt ChatGPT" />
                <CopyButton text={manualPrompt("MANUAL_GEMINI")} label="Sao chép prompt Gemini" />
              </div>
              <details className="rounded-md border p-2">
                <summary className="cursor-pointer text-xs">Xem prompt</summary>
                <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap text-xs" data-testid="manual-prompt">{manualPrompt("MANUAL_CHATGPT")}</pre>
              </details>
              {refDownloads.length ? (
                <ul className="text-xs">
                  {refDownloads.map((r) => (
                    <li key={r.title}>{r.url ? <a className="underline" href={r.url}>Tải ảnh tham chiếu: {r.title}</a> : `${r.title} (không có tệp)`}</li>
                  ))}
                </ul>
              ) : null}
              {snap.referenceVersions.length ? <p className="text-xs text-muted-foreground">Artwork tham chiếu bộ sưu tập: tải bản gốc ở bước 5 của artwork đó.</p> : null}
            </div>
            <ActionForm action={importManualAction.bind(null, ctx.project.id, plan.id)} submitLabel="Tải ảnh thủ công" testId="manual-upload-form">
              <input type="hidden" name="requestKey" value={requestKey} />
              <label className="text-sm">
                Ảnh (PNG, JPEG, WebP; tối đa 30 MB mỗi ảnh, tổng mỗi lần gửi dưới 32 MB)
                <input type="file" name="files" accept="image/png,image/jpeg,image/webp" multiple required className="mt-1 block w-full text-sm" />
              </label>
              <label className="text-sm">
                Nguồn
                <Select name="externalSource" defaultValue="ChatGPT">
                  <option>ChatGPT</option>
                  <option>Gemini</option>
                  <option>Khác</option>
                </Select>
              </label>
              <Input name="model" placeholder="Model (nếu biết)" aria-label="Model" />
              <Textarea name="notes" rows={2} placeholder="Ghi chú tạo ảnh bên ngoài" aria-label="Ghi chú" />
            </ActionForm>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ước tính trước khi chạy</CardTitle>
            <CardDescription>Máy chủ kiểm tra lại ngân sách, giới hạn và giữ chỗ chi phí trước mỗi lượt gọi.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm" data-testid="estimate">
            {estimateError ? <Alert variant="destructive">{estimateError}</Alert> : null}
            {estimate ? (
              <>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="py-1">Nhà cung cấp</th>
                      <th>Model</th>
                      <th>Số ảnh</th>
                      <th>Tham số</th>
                      <th>Tối đa / ảnh</th>
                      <th>Tối đa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {estimate.lines.map((l) => (
                      <tr key={l.provider} className="border-b align-top">
                        <td className="py-1">{l.label}</td>
                        <td>
                          {l.model ?? "—"} {l.modelStatus && l.modelStatus !== "CURRENT" ? <Badge variant="warning">{l.modelStatus}</Badge> : null}
                        </td>
                        <td>{l.count}</td>
                        <td>
                          {l.size?.providerValue ?? "—"} · {l.quality}
                          <div className="text-muted-foreground">{l.note}</div>
                        </td>
                        <td>{l.perImageVnd === null ? "chưa cấu hình" : `${l.perImageVnd.toLocaleString("vi-VN")} VND`}</td>
                        <td>{l.totalVnd === null ? "—" : `${l.totalVnd.toLocaleString("vi-VN")} VND`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <dl className="grid gap-1 text-xs sm:grid-cols-2">
                  <dt>Tổng tối đa lần này</dt>
                  <dd className="font-semibold" data-testid="estimate-total">{estimate.totalVnd.toLocaleString("vi-VN")} VND</dd>
                  <dt>Chi phí ảnh dự án đến nay</dt>
                  <dd>{estimate.projectCostVnd.toLocaleString("vi-VN")} VND</dd>
                  <dt>Ngân sách tháng còn</dt>
                  <dd>{estimate.monthly.remainingVnd.toLocaleString("vi-VN")} / {estimate.monthly.budgetVnd.toLocaleString("vi-VN")} VND</dd>
                  <dt>Lượt tạo/chỉnh ảnh còn của dự án</dt>
                  <dd>{estimate.ops.remaining} / {estimate.ops.limit}</dd>
                </dl>
                {estimate.warnings.map((w) => (
                  <Alert key={w} variant="warning">{w}</Alert>
                ))}
                {estimate.blockers.length ? (
                  <Alert variant="destructive" data-testid="estimate-blockers">
                    {estimate.blockers.map((b) => (
                      <p key={b}>{b}</p>
                    ))}
                  </Alert>
                ) : (
                  <ActionForm action={createJobAction.bind(null, ctx.project.id, plan.id, conf.id)} submitLabel="Tạo phương án" testId="create-job-form">
                    <input type="hidden" name="requestKey" value={requestKey} />
                    <input type="hidden" name="mode" value={mode} />
                    {estimate.lines.map((l) => (
                      <input key={l.provider} type="hidden" name={`count_${l.provider}`} value={l.count} />
                    ))}
                    {estimate.isPaid ? (
                      <label className="flex gap-2 text-sm">
                        <input type="checkbox" name="confirmPaid" /> Tôi đồng ý chi tối đa {estimate.totalVnd.toLocaleString("vi-VN")} VND cho lần tạo này.
                      </label>
                    ) : null}
                    {estimate.needsRatioAck ? (
                      <label className="flex gap-2 text-sm">
                        <input type="checkbox" name="acknowledgeRatio" /> Tôi hiểu ảnh sẽ không đúng tỉ lệ {snap.aspectRatio} và sẽ cắt hoặc thêm viền sau (không kéo giãn).
                      </label>
                    ) : null}
                  </ActionForm>
                )}
              </>
            ) : null}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
