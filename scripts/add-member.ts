/**
 * Grants an EXISTING Supabase Auth user access to HOMIES (adds them to "AppMember").
 *   pnpm supabase:add-member founder@example.com [--role FOUNDER|EDITOR|VIEWER] [--env <file>]
 * Requires SUPABASE_SECRET_KEY (admin task, run locally by the owner; never used by the app).
 * Create the user first in Supabase Dashboard → Authentication → Users → Add user.
 * Alternative without a secret key: run the SQL snippet in docs/SUPABASE_SETUP.md.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";
import { loadScriptEnv, requireVar } from "./lib/env";

async function main() {
  const { args } = loadScriptEnv();
  const email = args.find((a) => !a.startsWith("--"))?.toLowerCase();
  const roleIdx = args.indexOf("--role");
  const role = roleIdx >= 0 ? args[roleIdx + 1] : "FOUNDER";
  if (!email || !email.includes("@")) throw new Error("Usage: pnpm supabase:add-member <email> [--role FOUNDER|EDITOR|VIEWER]");
  if (!["FOUNDER", "EDITOR", "VIEWER"].includes(role ?? "")) throw new Error("Role must be FOUNDER, EDITOR or VIEWER");

  const admin = createClient<Database>(requireVar("NEXT_PUBLIC_SUPABASE_URL"), requireVar("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let userId: string | undefined;
  for (let page = 1; page <= 50 && !userId; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
    if (data.users.length < 200) break;
  }
  if (!userId) throw new Error(`No Auth user with email ${email}. Create it first in the Supabase Dashboard (Authentication → Add user).`);

  const { error } = await admin.from("AppMember").upsert({ userId, role }, { onConflict: "userId" });
  if (error) throw new Error(error.message);
  console.log(`Granted ${role} access to ${email}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
