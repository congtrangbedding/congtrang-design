import { config } from "dotenv";
import { anonClient, localEnv } from "./helpers/supabase-test";

/** Verifies the LOCAL Supabase stack is running and migrated before any test runs. */
export default async function setup() {
  config({ path: ".env.supabase-local", override: true, quiet: true });
  localEnv();
  const { error } = await anonClient().rpc("app_health");
  if (error) {
    throw new Error(`Local Supabase is not reachable or not migrated (${error.message}). Run: pnpm supabase:start`);
  }
}
