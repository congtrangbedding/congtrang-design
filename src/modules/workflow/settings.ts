import { z } from "zod";
import type { HomiesClient } from "@/lib/supabase/types";
import { DomainError, toDomainError } from "@/modules/knowledge/errors";

/**
 * Workflow UI preferences (ApplicationSetting "workflowSettings"). These only change NAVIGATION and DISPLAY: approval
 * gates, cost confirmation and budget limits are enforced server-side and never depend on these values.
 */
export const workflowSettingsSchema = z.object({
  autoAdvance: z.boolean().default(true),
  showProcessingStatus: z.boolean().default(true),
});
export type WorkflowSettings = z.infer<typeof workflowSettingsSchema>;
export const DEFAULT_WORKFLOW_SETTINGS: WorkflowSettings = workflowSettingsSchema.parse({});

export async function getWorkflowSettings(client: HomiesClient): Promise<WorkflowSettings> {
  const { data, error } = await client.from("ApplicationSetting").select("value").eq("key", "workflowSettings").maybeSingle();
  if (error) throw toDomainError(error);
  const parsed = workflowSettingsSchema.safeParse(data?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_WORKFLOW_SETTINGS;
}

export async function updateWorkflowSettings(client: HomiesClient, input: unknown): Promise<WorkflowSettings> {
  const parsed = workflowSettingsSchema.safeParse(input);
  if (!parsed.success) throw new DomainError("Cài đặt quy trình chưa hợp lệ.");
  const { error } = await client.from("ApplicationSetting").upsert({ key: "workflowSettings", value: parsed.data as never }, { onConflict: "key" });
  if (error) throw toDomainError(error);
  return parsed.data;
}
