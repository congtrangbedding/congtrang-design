"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { DomainError, type ActionState } from "@/modules/knowledge/errors";
import { parseNumberField, parseVndField } from "@/modules/knowledge/schemas";
import { updateSettings } from "@/modules/settings/settings";

export async function saveSettingsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireMember();
  try {
    await updateSettings(supabase, {
      monthlyAiBudgetVnd: parseVndField(formData.get("monthlyAiBudgetVnd")),
      qualityTargetScore: parseNumberField(formData.get("qualityTargetScore")),
      maxImageOperationsPerProject: parseNumberField(formData.get("maxImageOperationsPerProject")),
    });
  } catch (e) {
    if (e instanceof DomainError) return { ok: false, message: e.message, fieldErrors: e.fieldErrors };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã lưu cài đặt." };
}
