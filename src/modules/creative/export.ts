import type { ProjectRow } from "./context";
import { PROMPT_TARGET_LABEL, PROMPT_TARGETS } from "./constants";
import type { getWorkspace } from "./projects";
import type { StoredBrief } from "./validate";

type Ws = Awaited<ReturnType<typeof getWorkspace>>;

/** Structured export of the approved creative package (brief + per-artwork plans + prompts). */
export function exportJson(project: ProjectRow, ws: Ws) {
  const brief = ws.briefs.find((b) => b.isCurrent) ?? null;
  const plans = brief ? ws.plans.filter((p) => p.briefId === brief.id) : [];
  return {
    exportedAt: new Date().toISOString(),
    project: {
      code: project.code,
      name: project.name,
      productLine: project.productLine.code,
      collection: project.collectionName,
      productType: project.productType,
      expectedArtworkCount: project.artworkCount,
      exactTexts: project.exactTexts,
      dimensions: { widthCm: Number(project.widthCm), heightCm: Number(project.heightCm), aspectRatio: project.aspectRatio, shape: project.shape },
    },
    brief: brief ? { version: brief.version, status: brief.status, source: brief.source, approvedAt: brief.approvedAt, content: brief.content } : null,
    artworks: plans.map((p) => ({
      designCode: p.designCode,
      position: p.position,
      exactText: p.exactText,
      plan: p.plan,
      prompts: Object.fromEntries(ws.prompts.filter((x) => x.artworkPlanId === p.id).map((x) => [x.target, { prompt: x.prompt, settings: x.settings }])),
    })),
  };
}

export function exportMarkdown(project: ProjectRow, ws: Ws): string {
  const data = exportJson(project, ws);
  const b = data.brief?.content as StoredBrief | undefined;
  const out: string[] = [
    `# ${project.code} · ${project.name}`,
    "",
    `- Dòng sản phẩm: ${data.project.productLine}`,
    `- Bộ sưu tập: ${data.project.collection ?? "—"}`,
    `- Số artwork: ${data.project.expectedArtworkCount}`,
    `- Kích thước: ${data.project.dimensions.widthCm} × ${data.project.dimensions.heightCm} cm, tỉ lệ ${data.project.dimensions.aspectRatio}`,
    "",
  ];
  if (b && data.brief) {
    out.push(
      `## Master Design Brief v${data.brief.version} (${data.brief.status === "APPROVED" ? "đã duyệt" : "nháp"}, nguồn ${data.brief.source})`,
      "",
      `**Ý tưởng:** ${b.conceptTitle}`,
      "",
      `**Câu chuyện:** ${b.designStory}`,
      "",
      `**Khách hàng:** ${b.targetCustomer}`,
      "",
      `**Mục tiêu thương mại:** ${b.commercialObjective}`,
      "",
      `**Bảng màu:** ${b.colorPalette.map((c) => `${c.hex} ${c.name} (${c.role})`).join(", ")}`,
      "",
      `**Bố cục:** ${b.composition.layout}. Điểm nhấn: ${b.composition.focalPoint}. Lề an toàn ${b.composition.safeMarginCm} cm.`,
      "",
      `**Typography:** ${b.typography.style}`,
      "",
      `**Loại trừ:** ${b.negativeRequirements.join("; ")}`,
      "",
      "**Checklist chất lượng:**",
      ...b.qualityChecklist.map((q) => `- [ ] ${q}`),
      "",
    );
  }
  for (const a of data.artworks) {
    out.push(`## ${a.designCode} — “${a.exactText}”`, "");
    for (const t of PROMPT_TARGETS) {
      const p = a.prompts[t] as { prompt: string } | undefined;
      if (p) out.push(`### ${PROMPT_TARGET_LABEL[t]}`, "", "```text", p.prompt, "```", "");
    }
  }
  return out.join("\n");
}
