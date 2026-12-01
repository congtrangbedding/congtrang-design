"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ActionState } from "@/modules/knowledge/errors";

const signInSchema = z.object({
  email: z.email("Email không hợp lệ."),
  password: z.string().min(1, "Nhập mật khẩu."),
});

const SERVICE_ERROR =
  "Không kết nối được máy chủ đăng nhập (cấu hình Supabase của máy chủ sai hoặc mạng lỗi). Đây không phải lỗi mật khẩu. Kiểm tra /api/health.";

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
  let error: { code?: string; status?: number } | null;
  try {
    const supabase = await createSupabaseServerClient();
    ({ error } = await supabase.auth.signInWithPassword(parsed.data));
  } catch {
    return { ok: false, message: SERVICE_ERROR };
  }
  if (error) {
    // Wrong email/password: generic message that does not reveal whether the account exists.
    if (error.code === "invalid_credentials" || error.code === "email_not_confirmed" || error.status === 400) {
      return { ok: false, message: "Email hoặc mật khẩu không đúng." };
    }
    // Anything else (invalid API key, network, rate limit) is not the user's password: say so.
    return { ok: false, message: error.code === "over_request_rate_limit" ? "Đăng nhập sai quá nhiều lần. Đợi vài phút rồi thử lại." : SERVICE_ERROR };
  }
  redirect(safeNext(formData.get("next")));
}
