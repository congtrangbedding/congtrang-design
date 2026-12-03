import type { Tables } from "@/lib/supabase/types";
import type { AiSettings } from "@/modules/creative/ai-settings";
import { createVisionProvider, type VisionProviderFactory } from "@/modules/quality/providers";
import { proposedValues, storedLean, storedResult, type StoredDnaResult, type StoredLeanResult } from "./analyze";
import type { PaletteColor, TechnicalDna } from "./image-dna";
import type { ApplicableField } from "./schemas";

/** Serializable analysis view passed to client components. */
export type DnaView = {
  id: string;
  cached: boolean;
  status: "COMPLETED" | "INCOMPLETE";
  incompleteReason: string | null;
  mode: string;
  provider: string;
  model: string | null;
  promptVersion: string;
  createdAt: string;
  crossCheckKey: string | null;
  usageLogId: string | null;
  technical: TechnicalDna | null;
  palette: PaletteColor[];
  result: StoredDnaResult | null;
  /** V1.1: LEAN analyses (compact DNA + Smart Score). */
  analysisMode: "LEAN" | "DEEP";
  lean: StoredLeanResult | null;
  imageSource: string | null;
  rubricVersion: string | null;
  providerRequestId: string | null;
  proposed: Partial<Record<ApplicableField, unknown>>;
  confirmations: { fields: string[]; confirmedAt: string }[];
  outdated?: boolean;
  applied?: boolean;
  /** V1.2: analysed with a different preferred image than the one displayed now (potentially stale). */
  imageStale?: boolean;
};

export function toDnaView(a: Tables<"ReferenceArtworkAnalysis"> & { outdated?: boolean; applied?: boolean; imageStale?: boolean }, cached: boolean): DnaView {
  const technical = a.technical && Object.keys(a.technical as object).length ? (a.technical as unknown as TechnicalDna) : null;
  return {
    id: a.id,
    cached,
    status: a.status as DnaView["status"],
    incompleteReason: a.incompleteReason,
    mode: a.mode,
    provider: a.provider,
    model: a.model,
    promptVersion: a.promptVersion,
    createdAt: a.createdAt,
    crossCheckKey: a.crossCheckKey,
    usageLogId: a.usageLogId,
    technical,
    palette: (a.palette as unknown as PaletteColor[]) ?? [],
    result: storedResult(a),
    analysisMode: a.analysisMode === "LEAN" ? "LEAN" : "DEEP",
    lean: storedLean(a),
    imageSource: a.imageSource,
    rubricVersion: a.rubricVersion,
    providerRequestId: a.providerRequestId,
    proposed: proposedValues(a),
    confirmations: ((a.confirmations as unknown as { fields: string[]; confirmedAt: string }[]) ?? []).map((c) => ({ fields: c.fields, confirmedAt: c.confirmedAt })),
    outdated: a.outdated,
    applied: a.applied,
    imageStale: a.imageStale,
  };
}

export type ProviderStatus = { id: "OPENAI" | "GEMINI" | "MOCK"; label: string; ready: boolean; isPaid: boolean; model: string | null; note: string | null };

/** Actual provider status (no key values). MOCK is listed and labelled; it is never used as a silent fallback. */
export function providerStatuses(settings: AiSettings, factory: VisionProviderFactory = createVisionProvider): ProviderStatus[] {
  return (["OPENAI", "GEMINI", "MOCK"] as const).map((id) => {
    const p = factory(id, settings);
    const priced = id === "MOCK" || (settings[id === "OPENAI" ? "openai" : "gemini"].inputVndPer1M !== null && settings[id === "OPENAI" ? "openai" : "gemini"].outputVndPer1M !== null);
    return {
      id,
      label: id === "MOCK" ? "MOCK (thử nghiệm, không phải AI thật)" : id === "OPENAI" ? "OpenAI" : "Gemini",
      ready: p.notConfiguredReason === null && priced,
      isPaid: p.isPaid,
      model: p.model,
      note: p.notConfiguredReason ?? (priced ? null : "Chưa nhập giá token trong Cài đặt."),
    };
  });
}
