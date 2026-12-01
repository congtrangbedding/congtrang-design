import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { HomiesClient } from "@/lib/supabase/types";

export type MemberContext = { supabase: HomiesClient; userId: string; email: string | null; role: string };

/**
 * Returns the signed-in HOMIES member, or redirects. Call at the top of every page
 * and server action. RLS enforces the same rule in the database (defence in depth).
 */
export async function requireMember(): Promise<MemberContext> {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error } = await supabase.auth.getUser();
  if (error || !userData.user) redirect("/dang-nhap");

  const { data: member } = await supabase
    .from("AppMember")
    .select("role")
    .eq("userId", userData.user.id)
    .maybeSingle();
  if (!member) redirect("/dang-nhap?loi=khong-co-quyen");

  return { supabase, userId: userData.user.id, email: userData.user.email ?? null, role: member.role };
}

export const ROLE_LABEL: Record<string, string> = { FOUNDER: "Nhà sáng lập / Quản trị", EDITOR: "Thiết kế / Nhân viên", VIEWER: "Chỉ xem" };

/** Server-side role check (RLS enforces the same rules in the database). */
export function hasRole(ctx: Pick<MemberContext, "role">, roles: ("FOUNDER" | "EDITOR" | "VIEWER")[]) {
  return roles.includes(ctx.role as "FOUNDER");
}
