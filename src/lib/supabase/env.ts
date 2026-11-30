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

export function getSupabasePublicEnv(): SupabasePublicEnv {
  const env = readSupabasePublicEnv();
  if (!env) {
    throw new Error(
      "Supabase chưa được cấu hình: thiếu NEXT_PUBLIC_SUPABASE_URL hoặc NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (xem .env.example).",
    );
  }
  return env;
}
