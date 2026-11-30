import { promises as fs, constants as fsConstants } from "node:fs";
import path from "node:path";
import { isValidKey } from "./keys";
import type { StorageAdapter } from "./types";

export class StorageKeyError extends Error {}

export class LocalPrivateStorage implements StorageAdapter {
  private readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  /** Resolves a key to an absolute path, rejecting anything outside the root. */
  resolve(key: string): string {
    if (!isValidKey(key)) throw new StorageKeyError(`Khóa lưu trữ không hợp lệ: ${key}`);
    const full = path.resolve(this.root, ...key.split("/"));
    const rel = path.relative(this.root, full);
    if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new StorageKeyError("Đường dẫn nằm ngoài thư mục lưu trữ.");
    }
    return full;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    // "wx" = fail if the file exists → originals can never be overwritten.
    await fs.writeFile(full, data, { flag: "wx" });
    // Read-only permission (fully effective on POSIX; sets read-only attribute on Windows).
    await fs.chmod(full, 0o444).catch(() => undefined);
  }

  async get(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await fs.access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  async removeUncommitted(key: string): Promise<void> {
    const full = this.resolve(key);
    await fs.chmod(full, 0o644).catch(() => undefined);
    await fs.rm(full, { force: true });
  }

  async healthCheck(): Promise<boolean> {
    try {
      await fs.mkdir(this.root, { recursive: true });
      await fs.access(this.root, fsConstants.R_OK | fsConstants.W_OK);
      return true;
    } catch {
      return false;
    }
  }
}
