import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { getDb } from "@/lib/db";
import { LocalPrivateStorage } from "@/lib/storage/local";
import { resetAndSeed } from "./test-db";

/** Registers hooks: fresh seeded test DB per test, and an isolated temp storage root. */
export function setupIntegrationEnv() {
  const ctx = { db: getDb(), storage: undefined as unknown as LocalPrivateStorage, root: "" };

  beforeAll(async () => {
    ctx.root = await mkdtemp(path.join(os.tmpdir(), "homies-it-"));
    ctx.storage = new LocalPrivateStorage(ctx.root);
  });

  beforeEach(async () => {
    await resetAndSeed(ctx.db);
  });

  afterAll(async () => {
    await rm(ctx.root, { recursive: true, force: true }).catch(() => undefined);
  });

  return ctx;
}
