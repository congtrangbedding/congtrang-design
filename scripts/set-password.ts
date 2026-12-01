/**
 * Sets a new password for an EXISTING Supabase Auth user. The owner types it in a hidden prompt (twice).
 *   pnpm supabase:set-password <email> [--env <file>]
 * Requires SUPABASE_SECRET_KEY (admin task, run locally by the owner; never used by the app).
 * The password is never accepted as an argument, never printed and never written to disk.
 */
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";
import { loadScriptEnv, requireVar } from "./lib/env";

const MIN_LENGTH = 12;

function askHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) return reject(new Error("Run this in an interactive terminal (the password is typed, not piped)."));
    process.stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(value);
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const { file, args } = loadScriptEnv();
  const email = args.find((a) => !a.startsWith("--"))?.toLowerCase();
  if (!email || !email.includes("@")) throw new Error("Usage: pnpm supabase:set-password <email> [--env <file>]");

  const url = requireVar("NEXT_PUBLIC_SUPABASE_URL");
  const admin = createClient<Database>(url, requireVar("SUPABASE_SECRET_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let userId: string | undefined;
  for (let page = 1; page <= 50 && !userId; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
    if (data.users.length < 200) break;
  }
  if (!userId) throw new Error(`No Auth user with email ${email}.`);

  console.log(`Target: ${new URL(url).host} (${file})  ·  user: ${email}`);
  const pw = await askHidden(`New password (min ${MIN_LENGTH} characters, hidden): `);
  if (pw.length < MIN_LENGTH) throw new Error(`Password too short (min ${MIN_LENGTH}). Nothing changed.`);
  const again = await askHidden("Repeat the password: ");
  if (pw !== again) throw new Error("Passwords do not match. Nothing changed.");

  const { error } = await admin.auth.admin.updateUserById(userId, { password: pw });
  if (error) throw new Error(`Supabase refused the password: ${error.message}. Nothing changed.`);

  // Verify by signing in with the publishable key (same path as the login page), then discard the session.
  const anon = createClient<Database>(url, requireVar("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: signInError } = await anon.auth.signInWithPassword({ email, password: pw });
  if (signInError) throw new Error(`Password set, but test sign-in failed: ${signInError.message}`);
  const { data: member } = await anon.from("AppMember").select("role").eq("userId", userId).maybeSingle();
  await anon.auth.signOut();
  console.log(`Password updated for ${email}. Test sign-in OK · HOMIES access: ${member?.role ?? "NONE (run supabase:add-member)"}.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
