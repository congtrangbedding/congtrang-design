"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionState } from "@/modules/knowledge/errors";

const signInSchema = z.object({
  email: z.email("Email không hợp lệ."),
  password: z.string().min(1, "Nhập mật khẩu."),
});

/** Only same-site relative paths are allowed as the post-login destination. */
function safeNext(value: FormDataEntryValue | null): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/dang-nhap")) {
    return "/";
  }
  return value;
}

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = signInSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return { ok: false, message: "Thông tin đăng nhập chưa hợp lệ.", fieldErrors: fe };
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Generic message: do not reveal whether the account exists.
    return { ok: false, message: "Email hoặc mật khẩu không đúng." };
  }
  redirect(safeNext(formData.get("next")));
}
