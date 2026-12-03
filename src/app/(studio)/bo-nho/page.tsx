import { Plus } from "lucide-react";
import Link from "next/link";
import { ArtworkPreview } from "@/components/artwork-preview";
import { ClassificationBadge } from "@/components/knowledge-badges";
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

  const { supabase } = await requireMember();
  const [references, productLines] = await Promise.all([
    listReferences(supabase, { q, productLine, classification, imageStatus }),
    listProductLines(supabase),
  ]);
  const { urls: thumbs, normalized } = await displayThumbUrls(supabase, references);
  const filtered = Boolean(q || productLine || classification || imageStatus);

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

      <p className="mb-4 text-sm text-muted-foreground" data-testid="result-count">
        {references.length} tham chiếu
      </p>

      {references.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-sm text-muted-foreground">
            {filtered ? "Không có tham chiếu phù hợp với bộ lọc." : "Thư viện chưa có tham chiếu nào."}
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3" data-testid="reference-grid">
          {references.map((r) => (
            <li key={r.id}>
              <Link href={`/bo-nho/${r.id}`} className="group block">
                <Card className="overflow-hidden transition-shadow group-hover:shadow-md">
                  <div className="p-3">
                    <ArtworkPreview src={thumbs[r.id]} title={r.title} imageStatus={r.imageStatus} width={r.width} height={r.height} />
                    {normalized.has(r.id) ? <span className="mt-1 block text-[11px] text-muted-foreground" data-testid="card-normalized">Artwork chuẩn hóa</span> : null}
                  </div>
                  <CardContent className="flex flex-col gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ClassificationBadge value={r.classification} />
                      <span className="text-xs text-muted-foreground">{r.productLine.nameVi}</span>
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
