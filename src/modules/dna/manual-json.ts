/**
 * Manual DNA import helpers (pure): tolerant JSON extraction for answers pasted from ChatGPT / Gemini, and
 * actionable Vietnamese validation messages with the exact failing field path. Nothing is truncated or "repaired":
 * an answer that violates the schema is rejected with the reason, and the user's input stays untouched.
 */
import { z } from "zod";
import { InvalidAiOutputError } from "@/modules/creative/validate";
import { leanAnalysisSchema, type LeanAnalysis } from "./lean";
import { dnaAnalysisSchema, type DnaAnalysis } from "./schemas";

/** Extracts the JSON object: whole text, a ```json fenced block anywhere, or the outermost {...}. */
export function extractJsonText(text: string): string {
  const t = text.replace(/^﻿/, "").trim();
  if (!t) throw new InvalidAiOutputError("Chưa dán JSON kết quả.");
  const fence = t.match(/```(?:json|JSON)?\s*\n?([\s\S]*?)```/);
  if (fence?.[1]?.trim()) return fence[1].trim();
  if (t.startsWith("{")) return t;
  const first = t.indexOf("{");
  const last = t.lastIndexOf("}");
  if (first >= 0 && last > first) return t.slice(first, last + 1);
  throw new InvalidAiOutputError("Không tìm thấy đối tượng JSON (phải bắt đầu bằng “{” và kết thúc bằng “}”).");
}

function lineCol(text: string, pos: number) {
  const before = text.slice(0, pos);
  const line = before.split("\n").length;
  return { line, col: pos - before.lastIndexOf("\n") };
}

export function parseManualJson(text: string): unknown {
  const json = extractJsonText(text);
  try {
    return JSON.parse(json);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const lc = msg.match(/line (\d+) column (\d+)/);
    const pos = msg.match(/position (\d+)/);
    const where = lc ? `dòng ${lc[1]}, cột ${lc[2]}` : pos ? (({ line, col }) => `dòng ${line}, cột ${col}`)(lineCol(json, Number(pos[1]))) : null;
    throw new InvalidAiOutputError(`JSON sai cú pháp${where ? ` (${where})` : ""}: thường do thiếu dấu phẩy, ngoặc hoặc dấu nháy kép. Chi tiết: ${msg.slice(0, 160)}`);
  }
}

const pathOf = (path: PropertyKey[]) => (path.length ? path.map((p) => (typeof p === "number" ? `[${p}]` : String(p))).join(".").replace(/\.\[/g, "[") : "(gốc)");

/** One Vietnamese line per schema violation, with the exact path. */
export function describeIssues(error: z.ZodError, max = 8): string[] {
  return error.issues.slice(0, max).map((i) => {
    const at = pathOf(i.path);
    const issue = i as z.core.$ZodIssue & { input?: unknown; maximum?: number | bigint; minimum?: number | bigint; origin?: string; expected?: string; values?: unknown[] };
    switch (issue.code) {
      case "invalid_type":
        // Zod v4 does not include the input by default; its message ends with "received undefined" for a missing field.
        return /received undefined/.test(i.message) ? `${at}: thiếu trường bắt buộc` : `${at}: sai kiểu dữ liệu (cần ${issue.expected})`;
      case "too_big":
        return issue.origin === "array" ? `${at}: quá nhiều phần tử (tối đa ${issue.maximum})` : issue.origin === "string" ? `${at}: quá dài (tối đa ${issue.maximum} ký tự)` : `${at}: vượt giá trị tối đa ${issue.maximum}`;
      case "too_small":
        return issue.origin === "array" ? `${at}: quá ít phần tử (tối thiểu ${issue.minimum})` : `${at}: quá ngắn / quá nhỏ (tối thiểu ${issue.minimum})`;
      case "invalid_value":
        return `${at}: giá trị không hợp lệ (chỉ nhận: ${(issue.values ?? []).map((v) => JSON.stringify(v)).join(", ")})`;
      default:
        return `${at}: ${i.message}`;
    }
  });
}

/** Parses + validates a pasted answer against the real schema (the same one used for AI providers). */
export function validateManualDna(text: string): DnaAnalysis {
  const raw = parseManualJson(text);
  const parsed = dnaAnalysisSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = describeIssues(parsed.error);
    const more = parsed.error.issues.length > lines.length ? ` (và ${parsed.error.issues.length - lines.length} lỗi khác)` : "";
    throw new InvalidAiOutputError(`JSON không đúng cấu trúc phân tích DNA: ${lines.join("; ")}${more}. Không có gì được lưu; nội dung bạn dán được giữ nguyên để sửa.`);
  }
  return parsed.data;
}

/** LEAN manual import: same parsing and messages, validated against the LEAN schema used for providers. */
export function validateManualLean(text: string): LeanAnalysis {
  const raw = parseManualJson(text);
  const parsed = leanAnalysisSchema.safeParse(raw);
  if (!parsed.success) {
    const lines = describeIssues(parsed.error);
    const more = parsed.error.issues.length > lines.length ? ` (và ${parsed.error.issues.length - lines.length} lỗi khác)` : "";
    throw new InvalidAiOutputError(`JSON không đúng cấu trúc phân tích LEAN (DNA rút gọn + Smart Score): ${lines.join("; ")}${more}. Không có gì được lưu; nội dung bạn dán được giữ nguyên để sửa.`);
  }
  return parsed.data;
}

/** The manual schema IS the documented schema generated from dnaAnalysisSchema (single source). */
export { DNA_DOCUMENTED_JSON_SCHEMA as DNA_MANUAL_JSON_SCHEMA } from "./schemas";
