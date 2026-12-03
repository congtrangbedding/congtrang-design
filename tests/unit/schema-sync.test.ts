/**
 * Regression: the JSON Schema exported to ChatGPT / Gemini (manual mode) and the limits given to AI providers come from
 * the SAME Zod schema that validates the answer — every limit, including fields nested in objects and array items.
 * Found 2026-12-03: typography.language (40) and typography.unexpectedWatermarks[] (120) were rejected while the
 * exported schema of most modules carried no maxLength at all.
 */
import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { briefOutputSchema, conceptsOutputSchema, ruleProposalsOutputSchema, schemaFieldLimits, schemaLimitsBlock, toDocumentedJsonSchema, toProviderJsonSchema } from "@/modules/creative/schemas";
import { conceptsPrompt } from "@/modules/creative/ai-prompts";
import { DNA_MANUAL_JSON_SCHEMA } from "@/modules/dna/manual-json";
import { DNA_DOCUMENTED_JSON_SCHEMA, DNA_LIMITS, dnaAnalysisSchema } from "@/modules/dna/schemas";
import { buildDnaUser } from "@/modules/dna/analyze";
import { artworkRuleProposalsSchema, visionEvaluationSchema, VISION_DOCUMENTED_JSON_SCHEMA } from "@/modules/quality/schemas";
import { leanAnalysisSchema } from "@/modules/dna/lean";

type Node = Record<string, unknown>;
const SCHEMAS: [string, z.ZodType][] = [
  ["Creative Director (concepts)", conceptsOutputSchema],
  ["Master Design Brief", briefOutputSchema],
  ["Rule extraction (references)", ruleProposalsOutputSchema],
  ["Artwork Evaluation (vision)", visionEvaluationSchema],
  ["Rule extraction (artwork)", artworkRuleProposalsSchema],
  ["Artwork DNA Analyzer", dnaAnalysisSchema],
  ["LEAN DNA + Smart Score", leanAnalysisSchema],
];

/** Minimal valid instance generated from the documented JSON Schema. */
function instance(node: Node): unknown {
  if (Array.isArray(node.anyOf)) return instance((node.anyOf as Node[]).find((a) => a.type !== "null") ?? (node.anyOf as Node[])[0]!);
  if (Array.isArray(node.enum)) return (node.enum as unknown[]).find((v) => v !== null);
  if (Array.isArray(node.type)) return instance({ ...node, type: (node.type as string[]).find((t) => t !== "null") });
  switch (node.type) {
    case "string":
      if (node.pattern === "^#[0-9A-Fa-f]{6}$") return "#AABBCC";
      return "a".repeat(Math.max(1, (node.minLength as number | undefined) ?? 1));
    case "integer":
    case "number":
      return (node.minimum as number | undefined) ?? 0;
    case "boolean":
      return false;
    case "null":
      return null;
    case "array": {
      const n = Math.max(1, (node.minItems as number | undefined) ?? 1);
      return Array.from({ length: Math.min(n, (node.maxItems as number | undefined) ?? n) }, () => instance(node.items as Node));
    }
    case "object":
      return Object.fromEntries(Object.entries(node.properties as Record<string, Node>).map(([k, v]) => [k, instance(v)]));
  }
  throw new Error(`unsupported node ${JSON.stringify(node).slice(0, 80)}`);
}

/** Sets a value at "a.b[].c" (array items: index 0). */
function setAt(root: unknown, path: string, value: unknown) {
  const parts = path.split(".").flatMap((p) => (p.endsWith("[]") ? [p.slice(0, -2), 0] : [p])).filter((p) => p !== "");
  let cur = root as Record<string | number, unknown>;
  for (const p of parts.slice(0, -1)) cur = cur[p] as Record<string | number, unknown>;
  cur[parts[parts.length - 1]!] = value;
}
const issuePath = (path: PropertyKey[]) => path.map((p) => (typeof p === "number" ? "[]" : String(p))).join(".").replace(/\.\[\]/g, "[]");

function nodeAt(root: Node, path: string): Node {
  let n = root;
  for (const p of path.split(".")) {
    const isArr = p.endsWith("[]");
    const key = isArr ? p.slice(0, -2) : p;
    if (key) n = (n.properties as Record<string, Node>)[key]!;
    if (Array.isArray(n.anyOf)) n = (n.anyOf as Node[]).find((a) => a.type !== "null")!;
    if (isArr) n = n.items as Node;
    if (Array.isArray(n.anyOf)) n = (n.anyOf as Node[]).find((a) => a.type !== "null")!;
  }
  return n;
}

describe.each(SCHEMAS)("%s: exported schema ⇔ validation", (_name, schema) => {
  const documented = toDocumentedJsonSchema(schema) as Node;
  const limits = schemaFieldLimits(schema);

  it("every free-text string (nested included) has a maxLength in the exported schema", () => {
    const unbounded: string[] = [];
    const visit = (n: Node, path: string) => {
      if (Array.isArray(n.anyOf)) return (n.anyOf as Node[]).forEach((a) => visit(a, path));
      if (n.type === "string" && !n.enum && !n.pattern && typeof n.maxLength !== "number") unbounded.push(path);
      if (n.type === "array") visit(n.items as Node, `${path}[]`);
      if (n.type === "object") for (const [k, v] of Object.entries(n.properties as Record<string, Node>)) visit(v, path ? `${path}.${k}` : k);
    };
    visit(documented, "");
    expect(unbounded).toEqual([]);
  });

  it("the provider schema is the same schema minus string lengths only", () => {
    const stripped = JSON.parse(JSON.stringify(documented), (_k, v) => (v && typeof v === "object" && !Array.isArray(v) && v.type === "string" ? Object.fromEntries(Object.entries(v).filter(([k]) => k !== "minLength" && k !== "maxLength")) : v));
    expect(toProviderJsonSchema(schema)).toEqual(stripped);
  });

  it("a minimal instance generated from the exported schema passes validation", () => {
    const r = schema.safeParse(instance(documented));
    expect(r.success, r.success ? "" : JSON.stringify(r.error.issues.slice(0, 3))).toBe(true);
  });

  it("each string limit: exactly max passes, max + 1 is rejected at that exact path (no truncation)", () => {
    const strings = limits.filter((l) => l.kind === "string" && l.max !== undefined);
    expect(strings.length).toBeGreaterThan(0);
    for (const l of strings) {
      const ok = instance(documented);
      setAt(ok, l.path, "x".repeat(l.max!));
      const r1 = schema.safeParse(ok);
      expect(r1.success, `${l.path} at ${l.max}: ${r1.success ? "" : JSON.stringify(r1.error.issues[0])}`).toBe(true);
      const bad = instance(documented);
      setAt(bad, l.path, "x".repeat(l.max! + 1));
      const r2 = schema.safeParse(bad);
      expect(r2.success, `${l.path} at ${l.max! + 1} must fail`).toBe(false);
      if (!r2.success) expect(r2.error.issues.map((i) => issuePath(i.path))).toContain(l.path);
    }
  });

  it("each array limit: max + 1 items is rejected at that exact path", () => {
    for (const l of limits.filter((x) => x.kind === "array" && x.max !== undefined)) {
      const bad = instance(documented);
      setAt(bad, l.path, Array.from({ length: l.max! + 1 }, () => instance(nodeAt(documented, `${l.path}[]`))));
      const r = schema.safeParse(bad);
      expect(r.success, `${l.path} with ${l.max! + 1} items must fail`).toBe(false);
      if (!r.success) expect(r.error.issues.map((i) => issuePath(i.path))).toContain(l.path);
    }
  });

  it("the prompt limits block lists every constrained field with its exact limit", () => {
    const block = schemaLimitsBlock(schema);
    expect(block).toMatch(/TUÂN THỦ TUYỆT ĐỐI/);
    for (const l of limits.filter((x) => x.kind === "string" && x.max !== undefined)) expect(block).toContain(`- ${l.path}: `);
  });
});

describe("the two real failures of 2026-12-03 are now visible to the model and still enforced", () => {
  it("DNA manual export carries typography.language ≤ 40 and typography.unexpectedWatermarks[] ≤ 120", () => {
    expect(DNA_MANUAL_JSON_SCHEMA).toBe(DNA_DOCUMENTED_JSON_SCHEMA);
    const typo = ((DNA_MANUAL_JSON_SCHEMA.properties as Record<string, Node>).typography!.properties as Record<string, Node>);
    expect(typo.language).toMatchObject({ type: "string", maxLength: 40 });
    expect((typo.unexpectedWatermarks!.items as Node)).toMatchObject({ type: "string", maxLength: 120 });
    expect(DNA_LIMITS).toContain("- typography.language: tối đa 40 ký tự");
    expect(DNA_LIMITS).toContain("- typography.unexpectedWatermarks[]: tối đa 120 ký tự");
    expect(DNA_LIMITS).toContain("- typography.unexpectedWatermarks: tối đa 5 phần tử");
    const tooLong = dnaAnalysisSchema.safeParse({ ...(instance(DNA_DOCUMENTED_JSON_SCHEMA as Node) as object), typography: { ...(instance(DNA_DOCUMENTED_JSON_SCHEMA as Node) as { typography: object }).typography, language: "x".repeat(41) } });
    expect(tooLong.success).toBe(false);
  });
  it("prompts sent to AI providers include the limits (DNA, concepts) and the vision manual schema keeps nested limits", () => {
    const user = buildDnaUser({ productLines: [], existingCollections: [], confirmedRules: [], vocabulary: {} }, { width: 1, height: 1, orientation: "SQUARE" } as never);
    expect(user).toContain("typography.language: tối đa 40 ký tự");
    const p = conceptsPrompt({ project: { exactTexts: ["Lộc xuân về nhà"], artworkCount: 1, widthCm: 60, heightCm: 40, aspectRatio: "3:2", shape: "RECTANGLE" }, references: [] } as never);
    expect(p.user).toContain("concepts[].title: 1–160 ký tự");
    const vt = (VISION_DOCUMENTED_JSON_SCHEMA.properties as Record<string, Node>).textCheck!.properties as Record<string, Node>;
    expect(vt.detectedText).toMatchObject({ maxLength: 400 });
  });
});
