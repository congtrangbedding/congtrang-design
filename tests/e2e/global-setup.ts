import { config } from "dotenv";
import { ensureTestUsers, localEnv, resetLocalData } from "../helpers/supabase-test";

/** Resets the LOCAL Supabase data and ensures the test accounts exist. */
export default async function globalSetup() {
  config({ path: ".env.supabase-local", override: true, quiet: true });
  localEnv();
  await ensureTestUsers();
  await resetLocalData();
}
