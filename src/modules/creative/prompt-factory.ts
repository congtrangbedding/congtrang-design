/**
 * Image Prompt Factory (deterministic templates; NO AI call, NO image generation in Phase 02).
 * One shared requirement block keeps creative requirements identical across providers;
 * only the instruction framing changes per target. Settings contain only facts we know
 * (ratio, cm size) — no invented provider parameters.
 */
import { BRAND_RULES, type PromptTargetCode } from "./constants";
import type { StoredBrief } from "./validate";

export type PlanForPrompt = {
  id: string;
  position: number;
  designCode: string;
  exactText: string;
  widthCm: number;
  heightCm: number;
  aspectRatio: string;
  shape: string;
  plan: { title: string; layout: string; uniqueMessage: string; individualVariation: string; keyElements: string[] };
};

export type BuiltPrompt = { artworkPlanId: string; target: PromptTargetCode; prompt: string; settings: Record<string, unknown> };

function orientation(w: number, h: number): string {
  return w > h ? "landscape" : w < h ? "portrait" : "square";
}

/** The single source of creative requirements shared by every target. */
export function requirementBlock(brief: StoredBrief, plan: PlanForPrompt, totalArtworks: number): string {
  const palette = brief.colorPalette.map((c) => `${c.hex} (${c.name}: ${c.role})`).join("; ");
  const lines = [
    `ARTWORK ${plan.designCode}${totalArtworks > 1 ? ` — ${plan.position} of ${totalArtworks} in collection "${brief.collection ?? brief.projectCode}"` : ""}`,
    `Format: ${orientation(plan.widthCm, plan.heightCm)} ${plan.aspectRatio} aspect ratio, ${plan.shape.toLowerCase()} artwork for a ${plan.widthCm} × ${plan.heightCm} cm rug. Flat 2D design, full-bleed.`,
    plan.exactText === ""
      ? "NO TEXT: this artwork carries no words at all (only the small HOMIES signature); do not add any text or lettering."
      : `EXACT TEXT (render exactly as written, keep every Vietnamese diacritic, no other words): "${plan.exactText}"`,
    `Concept: ${brief.conceptTitle}. Story: ${brief.designStory}`,
    `Main subject: ${brief.mainSubject}`,
    `This artwork: ${plan.plan.title}. Layout: ${plan.plan.layout}. Message: ${plan.plan.uniqueMessage}.`,
    `Key elements: ${plan.plan.keyElements.join("; ")}`,
    `Supporting elements: ${brief.supportingElements.join("; ")}`,
    `Composition: ${brief.composition.layout}. Focal point: ${brief.composition.focalPoint}. Negative space: ${brief.composition.negativeSpace}. Keep important content ${brief.composition.safeMarginCm} cm inside the edges.`,
    `Color palette: ${palette}`,
    `Typography: ${brief.typography.style}. Placement: ${brief.typography.placement}. Hierarchy: ${brief.typography.hierarchy}.`,
  ];
  if (brief.collectionIdentity && totalArtworks > 1) {
    const c = brief.collectionIdentity;
    lines.push(
      `Collection consistency (same across all ${totalArtworks} artworks): ${c.sharedVisualLanguage}. Palette: ${c.sharedPalette}. Characters: ${c.characterConsistency}. Typography: ${c.typographyConsistency}. Decoration: ${c.decorativeConsistency}.`,
      `Variation for this artwork: ${plan.plan.individualVariation}`,
    );
  }
  lines.push(
    `Brand signature: small "HOMIES" text at the bottom-right corner (${brief.brandSignature.sizeNote}).`,
    `Rules: ${BRAND_RULES.join(" ")}`,
    `Avoid: ${brief.negativeRequirements.join("; ")}`,
  );
  const refs = brief.referenceLabels ?? brief.referenceIds.map((id) => ({ id, title: id, goldenCode: null, imageAvailable: false }));
  if (refs.length) {
    const list = refs.map((r) => `${r.title}${r.goldenCode ? ` (${r.goldenCode})` : ""}${r.imageAvailable ? "" : " — no image available, do not invent its look"}`).join("; ");
    lines.push(`Style references (direction only, do not copy): ${list}`);
  }
  return lines.join("\n");
}

export function buildPrompts(brief: StoredBrief, plans: PlanForPrompt[]): BuiltPrompt[] {
  const out: BuiltPrompt[] = [];
  for (const plan of plans) {
    const req = requirementBlock(brief, plan, plans.length);
    const settings = { aspectRatio: plan.aspectRatio, sizeCm: { width: plan.widthCm, height: plan.heightCm }, designCode: plan.designCode };
    out.push(
      {
        artworkPlanId: plan.id,
        target: "OPENAI_IMAGE",
        prompt: `Create one finished flat artwork image.\n${req}`,
        settings: { ...settings, note: "Chọn kích thước ảnh gần nhất với tỉ lệ này mà model hỗ trợ (Giai đoạn 03)." },
      },
      {
        artworkPlanId: plan.id,
        target: "GEMINI_IMAGE",
        prompt: `Generate a single flat artwork image (${plan.aspectRatio}).\n${req}`,
        settings: { ...settings, note: "Đặt tỉ lệ khung hình nếu model hỗ trợ (Giai đoạn 03)." },
      },
      {
        artworkPlanId: plan.id,
        target: "MANUAL_CHATGPT",
        prompt: `Hãy tạo MỘT ảnh artwork phẳng hoàn chỉnh theo yêu cầu dưới đây. Giữ nguyên chữ tiếng Việt từng dấu. Nếu tôi đính kèm ảnh tham chiếu, chỉ dùng để định hướng phong cách, không sao chép.\n\n${req}`,
        settings,
      },
      {
        artworkPlanId: plan.id,
        target: "MANUAL_GEMINI",
        prompt: `Tạo MỘT ảnh artwork phẳng (tỉ lệ ${plan.aspectRatio}) theo yêu cầu sau. Chữ tiếng Việt phải đúng tuyệt đối từng dấu. Ảnh tham chiếu (nếu có) chỉ để định hướng, không sao chép.\n\n${req}`,
        settings,
      },
    );
  }
  return out;
}
