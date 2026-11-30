import { getStorageRoot } from "@/lib/config";
import { LocalPrivateStorage } from "./local";
import type { StorageAdapter } from "./types";

let instance: StorageAdapter | undefined;

export function getStorage(): StorageAdapter {
  if (!instance) instance = new LocalPrivateStorage(getStorageRoot());
  return instance;
}

export type { StorageAdapter } from "./types";
