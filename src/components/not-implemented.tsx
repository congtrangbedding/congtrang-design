import { Construction } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "./page-header";

/** Clearly labels a module that is not built yet. Never shows simulated functionality. */
export function NotImplemented({ title, phase, phaseName, scope }: { title: string; phase: string; phaseName: string; scope: string[] }) {
  return (
    <>
      <PageHeader title={title} />
      <Card data-testid="not-implemented">
        <CardContent className="flex flex-col items-start gap-4 p-8">
          <div className="flex items-center gap-3">
            <Construction className="size-6 text-warning" aria-hidden />
            <h2 className="text-lg font-semibold">Chưa triển khai</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Mô-đun này thuộc <strong>Giai đoạn {phase}: {phaseName}</strong> và chưa được xây dựng. Không có chức năng
            nào trên trang này đang hoạt động.
          </p>
          <div>
            <p className="mb-2 text-sm font-medium">Phạm vi dự kiến:</p>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {scope.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
