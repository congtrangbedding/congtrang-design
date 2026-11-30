import { config } from "dotenv";

/**
 * Loads environment for CLI scripts. Default: .env.local then .env (same precedence as Next.js).
 * `--env <file>` loads only that file (e.g. --env .env.supabase-local for the local stack).
 * Never prints values.
 */
export function loadScriptEnv(argv: string[] = process.argv.slice(2)): { file: string; args: string[] } {
  const args = [...argv];
  const i = args.indexOf("--env");
  if (i >= 0) {
    const file = args[i + 1];
    if (!file) throw new Error("--env requires a file path");
    args.splice(i, 2);
    const r = config({ path: file, override: true, quiet: true });
    if (r.error) throw new Error(`Cannot read ${file}`);
    return { file, args };
  }
  config({ path: ".env.local", quiet: true });
  config({ path: ".env", quiet: true });
  return { file: ".env.local + .env", args };
}

export function requireVar(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Missing ${name}. Set it in .env.local (see .env.example). Value is never printed.`);
  return v;
}

export function describeVar(name: string): string {
  return process.env[name]?.trim() ? "set" : "MISSING";
}

/** Rejects a secret key placed in a NEXT_PUBLIC_ variable (it would be shipped to browsers). */
export function looksLikeSecretKey(value: string): boolean {
  if (value.startsWith("sb_secret_")) return true;
  const parts = value.split(".");
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8")) as { role?: string };
      return payload.role === "service_role";
    } catch {
      return false;
    }
  }
  return false;
}
