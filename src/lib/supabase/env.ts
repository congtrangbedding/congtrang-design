/**
 * Public Supabase configuration. Both values are safe to expose to the browser:
 * the publishable key only grants what RLS policies allow.
 * The secret key is NEVER read by the application runtime (only by CLI scripts).
 */
export type SupabasePublicEnv = { url: string; publishableKey: string };

export function readSupabasePublicEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) return null;
  try {
    new URL(url);
  } catch {
    return null;
  }
  return { url, publishableKey };
}

export type SupabaseTarget = "LOCAL" | "CLOUD";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]", "0.0.0.0", "host.docker.internal"]);

/** LOCAL = Supabase stack on this machine (Docker); CLOUD = hosted Supabase. Derived from the URL only. */
export function supabaseTarget(url: string): SupabaseTarget {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname) ? "LOCAL" : "CLOUD";
  } catch {
    return "LOCAL";
  }
}

/** Environment label for the UI. Never includes keys; null when Supabase is not configured. */
export function environmentLabel(): { target: SupabaseTarget; label: string } | null {
  const env = readSupabasePublicEnv();
  if (!env) return null;
  const target = supabaseTarget(env.url);
  return { target, label: target === "CLOUD" ? "SUPABASE CLOUD" : "LOCAL DEVELOPMENT" };
}

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const env = readSupabasePublicEnv();
  if (!env) {
    throw new Error(
      "Supabase chưa được cấu hình: thiếu NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (xem .env.example).",
    );
  }
  return env;
}
