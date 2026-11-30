/**
 * Storage adapter contract. Implementations must keep these guarantees:
 * server-generated keys, write-once (never overwrite), private (no public URLs).
 *   - SupabaseStorage: application runtime (private buckets, signed URLs).
 *   - LocalPrivateStorage: legacy local files (used only by the data-migration script).
 */
export interface StorageAdapter {
  /** Writes a new object. Must fail if the key already exists (write-once). */
  put(key: string, data: Buffer, contentType?: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  /** Removes an object. Only for rolling back a failed upload that no record references. */
  removeUncommitted(key: string): Promise<void>;
  /** Verifies the storage location is reachable. */
  healthCheck(): Promise<boolean>;
}

export interface SignedUrlStorage extends StorageAdapter {
  /** Short-lived signed URLs for private objects. Missing keys are omitted. */
  signedUrls(keys: string[], expiresInSeconds: number, options?: { download?: string }): Promise<Record<string, string>>;
}
