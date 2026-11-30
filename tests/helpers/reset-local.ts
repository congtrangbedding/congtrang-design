// Manual helper: wipe + re-seed the LOCAL Supabase stack (refuses non-local URLs).
import { config } from "dotenv";
config({ path: ".env.supabase-local", override: true, quiet: true });
const { resetLocalData } = await import("./supabase-test");
await resetLocalData();
console.log("Local Supabase data reset and re-seeded.");
