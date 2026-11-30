/**
 * Storage adapter contract. V1 uses private local disk; a future object-storage
 * adapter must keep the same guarantees: server-generated keys, write-once, private.
 */
export interface StorageAdapter {
  /** Writes a new object. Must fail if the key already exists (write-once). */
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  /** Removes an object. Only used to roll back a failed, never-committed upload. */
  removeUncommitted(key: string): Promise<void>;
  /** Verifies the storage location is reachable and writable. */
  healthCheck(): Promise<boolean>;
}
