import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { candidateStorage } from "@/lib/storage/supabase";
import { PRINT_STATUS_LABEL, listCollections } from "@/modules/library/library";
import { exportZipMaxBytes } from "@/modules/library/settings";

export const dynamic = "force-dynamic";

/** Collection completeness + handover package (manifest, README, individual files or size-limited ZIP). */
export default async function CollectionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { supabase, role } = await requireMember();
  const c = (await listCollections(supabase)).find((x) => x.code === code);
  if (!c) notFound();
  const { data: plans } = await supabase.from("ArtworkPlan").select("id, designCode, exactText").eq("briefId", c.briefId).order("position");
  const approved = c.members.filter((m) => m.status === "ACTIVE" && m.approval);
  const bytes = approved.reduce((s, m) => s + m.approval!.version.fileSizeBytes, 0);
  const zipMax = await exportZipMaxBytes(supabase);
  const founder = role === "FOUNDER";
  const originals = founder && c.complete ? await candidateStorage(supabase).signedUrls(approved.map((m) => m.approval!.version.storageKey), 600) : {};
  const identity = c.identity as Record<string, unknown> | null;

  return (
    <>
      <Link href="/kho?xem=bo" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Bộ sưu tập
      </Link>
      <h1 className="mb-1 text-2xl font-semibold" data-testid="collection-code">
        {c.code} · {c.name}
      </h1>
      <p className="mb-4 text-sm text-muted-foreground">
        {c.productLineCode} · {c.productType} · <Badge variant={c.complete ? "success" : "warning"} data-testid="collection-completeness">{c.approved}/{c.expectedCount} artwork đã phê duyệt</Badge>
      </p>
      {identity ? (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="text-sm">Bản sắc chung (từ brief đã duyệt)</CardTitle>
          </CardHeader>
          <CardContent className="text-xs">
            <pre className="whitespace-pre-wrap">{JSON.stringify(identity, null, 2)}</pre>
          </CardContent>
        </Card>
      ) : null}
      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-sm">Artwork trong bộ</CardTitle>
          <CardDescription>Mỗi vị trí cần đúng artwork của kế hoạch đó; không dùng artwork trùng để lấp chỗ thiếu.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-1 text-sm" data-testid="collection-members">
            {(plans ?? []).map((p) => {
              const m = c.members.find((x) => x.artworkPlanId === p.id);
              return (
                <li key={p.id}>
                  {p.designCode} «{p.exactText}»:{" "}
                  {m && m.status === "ACTIVE" ? (
                    <Link className="underline" href={`/kho/${m.code}`}>
                      {m.code} · {PRINT_STATUS_LABEL[m.printStatus]}
                    </Link>
                  ) : (
                    <span className="text-destructive">thiếu artwork đã phê duyệt</span>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
      <Card data-testid="handover">
        <CardHeader>
          <CardTitle className="text-sm">Bàn giao cho Combo Image Factory / nhà cung cấp</CardTitle>
          <CardDescription>
            Gói gồm tệp gốc đã phê duyệt, manifest.json (schema 1.0) và README tiếng Việt. Không có mockup, không áp chất liệu, không có tích hợp tự động.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          {!c.complete ? (
            <Alert variant="warning" data-testid="handover-blocked">
              Bộ sưu tập chưa đầy đủ ({c.approved}/{c.expectedCount}). Chưa thể bàn giao bộ; artwork đã duyệt riêng vẫn xuất được từng cái.
            </Alert>
          ) : !founder ? (
            <p className="text-muted-foreground">Chỉ nhà sáng lập được xuất gói bàn giao.</p>
          ) : (
            <>
              <a className="underline" href={`/kho/goi?bo=${c.code}&ho=EXTERNAL&dang=manifest`} data-testid="download-manifest">
                Tải manifest.json (hồ sơ bên ngoài)
              </a>
              {bytes <= zipMax ? (
                <>
                  <a className="underline" href={`/kho/goi?bo=${c.code}&ho=EXTERNAL&dang=zip`} data-testid="download-zip">
                    Tải gói ZIP — bên ngoài (≈ {(bytes / 1048576).toFixed(1)} MB)
                  </a>
                  <a className="underline" href={`/kho/goi?bo=${c.code}&ho=INTERNAL&dang=zip`}>
                    Tải gói ZIP — nội bộ (kèm quality-summary.json)
                  </a>
                </>
              ) : (
                <Alert>Gói ≈ {(bytes / 1048576).toFixed(1)} MB vượt giới hạn ZIP {(zipMax / 1048576).toFixed(0)} MB của máy chủ: tải manifest rồi tải từng tệp bên dưới (đối chiếu SHA-256).</Alert>
              )}
              <ul className="text-xs">
                {approved.map((m) => (
                  <li key={m.id}>
                    {originals[m.approval!.version.storageKey] ? (
                      <a className="underline" href={`/kho/${m.code}/tai-xuong?loai=goc`}>
                        {m.code}
                      </a>
                    ) : (
                      m.code
                    )}{" "}
                    · SHA-256 {m.approval!.sha256}
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
