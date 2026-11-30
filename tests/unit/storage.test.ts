import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isValidKey, newImageKey } from "@/lib/storage/keys";
import { LocalPrivateStorage, StorageKeyError } from "@/lib/storage/local";

let root: string;
let storage: LocalPrivateStorage;

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "homies-storage-"));
  storage = new LocalPrivateStorage(root);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true }).catch(() => undefined);
});

describe("storage keys", () => {
  it("generates server-side keys that never include user filenames", () => {
    const key = newImageKey("references", "png", new Date("2026-11-30T00:00:00Z"));
    expect(key).toMatch(/^references\/2026\/11\/[0-9a-f-]{36}\.png$/);
    expect(isValidKey(key)).toBe(true);
  });

  it.each(["../secret.png", "references/../../etc/passwd.png", "/abs/path.png", "C:\\win\\x.png", "references/a b.png", "references/x.exe", ""])(
    "rejects unsafe key %j",
    (key) => {
      expect(isValidKey(key)).toBe(false);
      expect(() => storage.resolve(key)).toThrow(StorageKeyError);
    },
  );
});

describe("local private storage", () => {
  it("stores and reads back the exact original bytes", async () => {
    const key = newImageKey("references", "png");
    const data = Buffer.from([1, 2, 3, 4, 5]);
    await storage.put(key, data);
    expect(await storage.exists(key)).toBe(true);
    expect(Buffer.compare(await storage.get(key), data)).toBe(0);
  });

  it("is write-once: an existing original can never be overwritten", async () => {
    const key = newImageKey("references", "png");
    await storage.put(key, Buffer.from("original"));
    await expect(storage.put(key, Buffer.from("replacement"))).rejects.toThrow();
    expect((await storage.get(key)).toString()).toBe("original");
  });

  it("keeps files inside the storage root", async () => {
    const key = newImageKey("references", "webp");
    expect(storage.resolve(key).startsWith(path.resolve(root))).toBe(true);
  });

  it("reports healthy when the root is writable", async () => {
    expect(await storage.healthCheck()).toBe(true);
  });
});
