import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireMember } from "@/lib/auth";
import { listProductLines } from "@/modules/knowledge/references";
import { PRODUCT_LINE_CODES, type ProductLineCode } from "@/modules/knowledge/constants";
import { listFounderEvaluationOptions } from "@/modules/knowledge/evaluations";
import { createRuleAction } from "../actions";
import { RuleForm } from "../rule-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tạo quy tắc" };

export default async function NewRulePage({ searchParams }: { searchParams: Promise<{ danhgia?: string; dong?: string }> }) {
  const { danhgia, dong } = await searchParams;
  const { supabase } = await requireMember();
  const [productLines, evaluations] = await Promise.all([listProductLines(supabase), listFounderEvaluationOptions(supabase)]);
  const preselectedEval = evaluations.some((e) => e.id === danhgia) && danhgia ? [danhgia] : [];
  const preselectedLine = PRODUCT_LINE_CODES.includes(dong as ProductLineCode) && dong ? [dong] : [];

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Tạo quy tắc thương mại</CardTitle>
      </CardHeader>
      <CardContent>
        <RuleForm
          action={createRuleAction}
          mode="create"
          productLines={productLines}
          evaluations={evaluations}
          values={{ statement: "", rationale: "", productLineCodes: preselectedLine, sourceEvaluationIds: preselectedEval }}
        />
      </CardContent>
    </Card>
  );
}
