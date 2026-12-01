import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form-controls";
import { requireMember } from "@/lib/auth";
import { candidateStorage } from "@/lib/storage/supabase";
import { cn } from "@/lib/utils";
import { PRODUCT_LINE_CODES } from "@/modules/knowledge/constants";
import { MASTER_STATUS_LABEL, PRINT_STATUS_LABEL, filterLibrary, lineCounts, listCollections, loadLibrary, type LibraryFilters } from "@/modules/library/library";

export const dynamic = "force-dynamic";
export const metadata = { title: "Kho Artwork" };

type Search = { q?: string; dong?: string; bst?: string; pc?: string; the?: string; tu?: string; den?: string; diem?: string; in?: string; tt?: string; sx?: string; xem?: string; trang?: string };

/** Master Artwork Library: only versions with an ACTIVE Phase 04 approval (real records only; no samples). */
export default async function LibraryPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const { supabase } = await requireMember();
  const { data: health } = await supabase.rpc("app_health");
  if (!(health as { phase05?: boolean } | null)?.phase05) {
    return (
      <>
        <PageHeader title="Kho Artwork" />
        <Alert variant="warning">Kho Artwork cần migration Giai đoạn 05 trên Supabase đang kết nối (xem docs/SUPABASE_DEPLOYMENT.md).</Alert>
      </>
    );
  }
  const items = await loadLibrary(supabase);
  const view = sp.xem === "ds" ? "list" : sp.xem === "bo" ? "collections" : "grid";
  const filters: LibraryFilters = {
    q: sp.q,
    line: sp.dong,
    collection: sp.bst,
    style: sp.pc,
    tag: sp.the,
    from: sp.tu,
    to: sp.den,
    minScore: sp.diem ? Number(sp.diem) : undefined,
    print: sp.in,
    status: (["ALL", "REVOKED", "ARCHIVED"].includes(sp.tt ?? "") ? sp.tt : "ACTIVE") as LibraryFilters["status"],
    sort: (["oldest", "score", "code"].includes(sp.sx ?? "") ? sp.sx : "newest") as LibraryFilters["sort"],
    page: Number(sp.trang) || 1,
    pageSize: view === "list" ? 50 : 24,
  };
  const result = filterLibrary(items, filters);
  const counts = lineCounts(items);
  const previews = await candidateStorage(supabase).signedUrls(result.rows.map((r) => r.approval?.version.previewKey).filter((k): k is string => Boolean(k)), 1800);
  const collections = view === "collections" ? await listCollections(supabase) : [];
  const qs = (over: Partial<Search>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...over })) if (v) p.set(k, String(v));
    return `/kho?${p.toString()}`;
  };
  const tags = [...new Set(items.flatMap((i) => i.tags))].sort();
  const styles = [...new Set(items.map((i) => i.style).filter((s): s is string => Boolean(s)))].sort();
  const cols = [...new Map(items.filter((i) => i.collection).map((i) => [i.collection!.code, i.collection!])).values()];

  return (
    <>
      <PageHeader title="Kho Artwork" description="Master Artwork đã được nhà sáng lập phê duyệt (theo đúng phiên bản). Không có dữ liệu mẫu." />
      <div className="mb-4 flex flex-wrap gap-2 text-sm" data-testid="line-counts">
        <Link href={qs({ dong: undefined, trang: undefined })} className={cn("rounded-md border px-3 py-1", !sp.dong ? "border-primary bg-primary/5" : "hover:bg-muted")}>
          Tất cả ({Object.values(counts).reduce((a, b) => a + b, 0)})
        </Link>
        {PRODUCT_LINE_CODES.map((c) => (
          <Link key={c} href={qs({ dong: c, trang: undefined })} className={cn("rounded-md border px-3 py-1", sp.dong === c ? "border-primary bg-primary/5" : "hover:bg-muted")}>
            {c} ({counts[c]})
          </Link>
        ))}
        <span className="ml-auto flex gap-2">
          {[
            { k: undefined, l: "Lưới" },
            { k: "ds", l: "Danh sách" },
            { k: "bo", l: "Bộ sưu tập" },
          ].map((v) => (
            <Link key={v.l} href={qs({ xem: v.k, trang: undefined })} className={cn("rounded-md border px-3 py-1", (sp.xem ?? undefined) === v.k ? "border-primary bg-primary/5" : "hover:bg-muted")}>
              {v.l}
            </Link>
          ))}
        </span>
      </div>

      <form className="mb-6 grid gap-2 rounded-lg border bg-card p-3 text-sm sm:grid-cols-3 lg:grid-cols-6" data-testid="library-filters">
        {sp.dong ? <input type="hidden" name="dong" value={sp.dong} /> : null}
        {sp.xem ? <input type="hidden" name="xem" value={sp.xem} /> : null}
        <Input name="q" defaultValue={sp.q} placeholder="Tìm mã, tên, chữ, dự án…" aria-label="Tìm kiếm" className="lg:col-span-2" />
        <Select name="bst" defaultValue={sp.bst ?? ""} aria-label="Bộ sưu tập">
          <option value="">Mọi bộ sưu tập</option>
          {cols.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} · {c.name}
            </option>
          ))}
        </Select>
        <Select name="pc" defaultValue={sp.pc ?? ""} aria-label="Phong cách">
          <option value="">Mọi phong cách</option>
          {styles.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
        <Select name="the" defaultValue={sp.the ?? ""} aria-label="Thẻ">
          <option value="">Mọi thẻ</option>
          {tags.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
        <Select name="in" defaultValue={sp.in ?? ""} aria-label="Kiểm tra in">
          <option value="">Mọi trạng thái in</option>
          {Object.entries(PRINT_STATUS_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <Input name="tu" type="date" defaultValue={sp.tu} aria-label="Duyệt từ ngày" />
        <Input name="den" type="date" defaultValue={sp.den} aria-label="Duyệt đến ngày" />
        <Input name="diem" type="number" min={0} max={100} defaultValue={sp.diem} placeholder="Điểm nhà sáng lập ≥" aria-label="Điểm nhà sáng lập tối thiểu" />
        <Select name="tt" defaultValue={sp.tt ?? "ACTIVE"} aria-label="Trạng thái">
          <option value="ACTIVE">Đang phê duyệt</option>
          <option value="REVOKED">Đã thu hồi</option>
          <option value="ARCHIVED">Đã lưu trữ</option>
          <option value="ALL">Tất cả</option>
        </Select>
        <Select name="sx" defaultValue={sp.sx ?? "newest"} aria-label="Sắp xếp">
          <option value="newest">Mới duyệt nhất</option>
          <option value="oldest">Cũ nhất</option>
          <option value="score">Điểm nhà sáng lập</option>
          <option value="code">Mã</option>
        </Select>
        <Button type="submit" size="sm">
          Lọc
        </Button>
      </form>

      {view === "collections" ? (
        collections.length === 0 ? (
          <Alert>Chưa có bộ sưu tập nào (bộ sưu tập được tạo khi một artwork của combo được phê duyệt).</Alert>
        ) : (
          <div className="grid gap-4 md:grid-cols-2" data-testid="collection-list">
            {collections.map((c) => (
              <Link key={c.id} href={`/kho/bo/${c.code}`}>
                <Card className="h-full hover:border-primary">
                  <CardContent className="flex flex-col gap-1 p-4 text-sm">
                    <span className="font-semibold">
                      {c.code} · {c.name}
                    </span>
                    <span>
                      {c.productLineCode} · {c.productType} · <Badge variant={c.complete ? "success" : "warning"}>{c.approved}/{c.expectedCount} đã phê duyệt</Badge>
                    </span>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )
      ) : result.total === 0 ? (
        <Alert data-testid="library-empty">
          {items.length === 0 ? "Kho chưa có Master Artwork nào. Artwork xuất hiện ở đây sau khi được phê duyệt ở Artwork Studio → Bước 6." : "Không có artwork khớp bộ lọc."}
        </Alert>
      ) : view === "list" ? (
        <table className="w-full text-sm" data-testid="library-list">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-2">Mã</th>
              <th>Tên</th>
              <th>Chữ</th>
              <th>Dòng</th>
              <th>Bộ</th>
              <th>Điểm NSL</th>
              <th>In</th>
              <th>Duyệt</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((i) => (
              <tr key={i.id} className="border-t">
                <td className="py-2">
                  <Link className="underline" href={`/kho/${i.code}`}>
                    {i.code}
                  </Link>
                </td>
                <td>{i.title}</td>
                <td>«{i.plan.exactText}»</td>
                <td>{i.productLineCode}</td>
                <td>{i.collection?.code ?? "—"}</td>
                <td>{i.approval?.founder ? `${i.approval.founder.aestheticScore}/${i.approval.founder.commercialScore}` : "Không có"}</td>
                <td>{PRINT_STATUS_LABEL[i.printStatus]}</td>
                <td>{i.approval ? new Date(i.approval.approvedAt).toLocaleDateString("vi-VN") : MASTER_STATUS_LABEL[i.status]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" data-testid="library-grid">
          {result.rows.map((i) => {
            const key = i.approval?.version.previewKey;
            return (
              <Link key={i.id} href={`/kho/${i.code}`} data-testid="library-card">
                <Card className="h-full overflow-hidden hover:border-primary">
                  {key && previews[key] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={previews[key]} alt={i.title} loading="lazy" className="aspect-[3/2] w-full bg-muted object-contain" />
                  ) : (
                    <div className="flex aspect-[3/2] items-center justify-center bg-muted text-xs text-muted-foreground">{MASTER_STATUS_LABEL[i.status]}</div>
                  )}
                  <CardContent className="flex flex-col gap-1 p-3 text-sm">
                    <span className="font-semibold">{i.code}</span>
                    <span>{i.title}</span>
                    <span className="text-xs text-muted-foreground">
                      «{i.plan.exactText}» · {i.productLineCode}
                      {i.collection ? ` · ${i.collection.code}` : ""}
                    </span>
                    <span className="flex flex-wrap gap-1 text-xs">
                      <Badge variant={i.status === "ACTIVE" ? "success" : "outline"}>{MASTER_STATUS_LABEL[i.status]}</Badge>
                      <Badge variant="outline">{PRINT_STATUS_LABEL[i.printStatus]}</Badge>
                    </span>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      {view !== "collections" && result.pages > 1 ? (
        <nav className="mt-6 flex items-center gap-3 text-sm" aria-label="Trang">
          {result.page > 1 ? <Link href={qs({ trang: String(result.page - 1) })}>← Trước</Link> : null}
          <span>
            Trang {result.page}/{result.pages} · {result.total} artwork
          </span>
          {result.page < result.pages ? <Link href={qs({ trang: String(result.page + 1) })}>Sau →</Link> : null}
        </nav>
      ) : null}
    </>
  );
}
