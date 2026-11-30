import "server-only";
import type { ProviderOption } from "@/components/creative/provider-run-form";
import type { HomiesClient } from "@/lib/supabase/types";
import type { AiSettings } from "@/modules/creative/ai-settings";
import { estimateConcepts } from "@/modules/creative/engine";
import { providerStatuses } from "@/modules/creative/providers/registry";

/** Provider choices with server-side status and (for paid, ready providers) a cost estimate. */
export async function providerOptions(client: HomiesClient, settings: AiSettings, projectId: string | null): Promise<ProviderOption[]> {
  const statuses = providerStatuses(settings).filter((s) => s.id !== "MANUAL");
  return Promise.all(
    statuses.map(async (s) => {
      let estimateVnd: number | null = null;
      if (s.isPaid && s.ready && projectId) {
        const e = await estimateConcepts(client, projectId, s.id as "OPENAI" | "GEMINI").catch(() => null);
        estimateVnd = e?.costVnd ?? null;
      }
      return { id: s.id as ProviderOption["id"], label: s.label, ready: s.ready, isPaid: s.isPaid, model: s.model, note: s.note, estimateVnd };
    }),
  );
}
