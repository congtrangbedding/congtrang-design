import { beforeAll, beforeEach } from "vitest";
import type { HomiesClient } from "@/lib/supabase/types";
import { TEST_USERS, ensureTestUsers, resetLocalData, signedInClient } from "./supabase-test";

/**
 * Registers hooks: signed-in founder (member) and outsider (non-member) clients,
 * and a freshly seeded local Supabase dataset before each test.
 */
export function setupIntegrationEnv() {
  const ctx = { founder: undefined as unknown as HomiesClient, outsider: undefined as unknown as HomiesClient, editor: undefined as unknown as HomiesClient, viewer: undefined as unknown as HomiesClient };

  beforeAll(async () => {
    await ensureTestUsers();
    ctx.founder = await signedInClient(TEST_USERS.founder);
    ctx.outsider = await signedInClient(TEST_USERS.outsider);
    ctx.editor = await signedInClient(TEST_USERS.editor);
    ctx.viewer = await signedInClient(TEST_USERS.viewer);
  });

  beforeEach(async () => {
    await resetLocalData();
  });

  return ctx;
}
