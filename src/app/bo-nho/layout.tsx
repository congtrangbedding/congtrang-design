import { KnowledgeTabs } from "./knowledge-tabs";

export default function KnowledgeLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="mb-2">
        <h1 className="text-2xl font-semibold tracking-tight">Bộ nhớ HOMIES</h1>
        <p className="mt-1 text-sm text-muted-foreground">Tham chiếu, đánh giá của nhà sáng lập và quy tắc chuyên gia.</p>
      </div>
      <KnowledgeTabs />
      {children}
    </>
  );
}
