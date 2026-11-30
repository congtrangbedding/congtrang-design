import { Badge } from "@/components/ui/badge";
import {
  CLASSIFICATION_LABEL,
  RULE_STATUS_LABEL,
  VALIDATION_LABEL,
  type Classification,
  type RuleStatusCode,
} from "@/modules/knowledge/constants";

export function ClassificationBadge({ value }: { value: Classification }) {
  const variant =
    value === "GOLDEN_REFERENCE"
      ? "gold"
      : value === "POSITIVE_REFERENCE"
        ? "success"
        : value === "NEGATIVE_REFERENCE"
          ? "destructive"
          : "outline";
  return <Badge variant={variant}>{CLASSIFICATION_LABEL[value]}</Badge>;
}

export function RuleStatusBadge({ value }: { value: RuleStatusCode }) {
  const variant = value === "CONFIRMED" ? "success" : value === "PROPOSED" ? "warning" : "outline";
  return <Badge variant={variant}>{RULE_STATUS_LABEL[value]}</Badge>;
}

export function ValidationBadge({ value }: { value: keyof typeof VALIDATION_LABEL }) {
  const variant = value === "PASSED" ? "success" : value === "FAILED" ? "destructive" : "outline";
  return <Badge variant={variant}>{VALIDATION_LABEL[value]}</Badge>;
}

/** Shows a score or an explicit "not evaluated" marker; never a placeholder number. */
export function Score({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tabular-nums">
        {value === null ? <span className="text-sm font-normal text-muted-foreground">Chưa có</span> : value}
      </span>
    </div>
  );
}
