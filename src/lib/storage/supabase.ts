import type { HomiesClient } from "@/lib/supabase/types";
import { isValidKey } from "./keys";
import { StorageKeyError } from "./local";
import type { SignedUrlStorage } from "./types";

export const BUCKETS = {
  references: "homies-references",
  previews: "homies-previews",
  candidates: "homies-candidates",
  /** Phase 06 Smart Template: commercial source images, material photographs and their WebP previews. */
  commercial: "homies-commercial",
} as const;

export class StorageWriteError extends Error {}

/**
 * Private Supabase Storage bucket accessed as the signed-in user (storage RLS applies).
 * Uploads use upsert:false and the bucket has no UPDATE policy, so objects can never be overwritten.
 */
export class SupabaseStorage implements SignedUrlStorage {
  constructor(
    private readonly client: HomiesClient,
    readonly bucket: string,
  ) {}

  private check(key: string) {
    if (!isValidKey(key)) throw new StorageKeyError(`Khóa lưu trữ không hợp lệ: ${key}`);
  }

  async put(key: string, data: Buffer, contentType = "application/octet-stream"): Promise<void> {
    this.check(key);
    const { error } = await this.client.storage.from(this.bucket).upload(key, data, {
      contentType,
      upsert: false,
      cacheControl: "31536000",
    });
    if (error) throw new StorageWriteError(`Không lưu được tệp vào ${this.bucket}: ${error.message}`);
  }

  async get(key: string): Promise<Buffer> {
    this.check(key);
    const { data, error } = await this.client.storage.from(this.bucket).download(key);
    if (error || !data) throw new StorageWriteError(`Không đọc được tệp: ${error?.message ?? "không rõ"}`);
    return Buffer.from(await data.arrayBuffer());
  }

  async exists(key: string): Promise<boolean> {
    this.check(key);
    const { data } = await this.client.storage.from(this.bucket).exists(key);
    return Boolean(data);
  }

  async removeUncommitted(key: string): Promise<void> {
    this.check(key);
    // Storage policy only allows deleting objects that no database row references.
    await this.client.storage.from(this.bucket).remove([key]);
  }

  async healthCheck(): Promise<boolean> {
    const { error } = await this.client.storage.from(this.bucket).list("", { limit: 1 });
    return !error;
  }

  async signedUrls(keys: string[], expiresInSeconds: number, options?: { download?: string }): Promise<Record<string, string>> {
    const valid = Array.from(new Set(keys.filter((k) => isValidKey(k))));
    if (valid.length === 0) return {};
    if (options?.download !== undefined && valid.length === 1) {
      const { data } = await this.client.storage
        .from(this.bucket)
        .createSignedUrl(valid[0]!, expiresInSeconds, { download: options.download || true });
      return data?.signedUrl ? { [valid[0]!]: data.signedUrl } : {};
    }
    const { data } = await this.client.storage.from(this.bucket).createSignedUrls(valid, expiresInSeconds);
    const out: Record<string, string> = {};
    for (const item of data ?? []) if (item.path && item.signedUrl && !item.error) out[item.path] = item.signedUrl;
    return out;
  }
}

export function referenceStorage(client: HomiesClient) {
  return new SupabaseStorage(client, BUCKETS.references);
}

export function previewStorage(client: HomiesClient) {
  return new SupabaseStorage(client, BUCKETS.previews);
}

export function candidateStorage(client: HomiesClient) {
  return new SupabaseStorage(client, BUCKETS.candidates);
}

export function commercialStorage(client: HomiesClient) {
  return new SupabaseStorage(client, BUCKETS.commercial);
}
