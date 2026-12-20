import type { VaultRecord } from "../types";

export interface RateLimitEntry {
  count: number;
  resetAt: number; // epoch ms
}

export interface StorageAdapter {
  getVault(id: string): Promise<VaultRecord | null>;
  saveVault(record: VaultRecord): Promise<void>;
  deleteVault(id: string): Promise<boolean>;
  getRateLimit(key: string): Promise<RateLimitEntry | null>;
  incrementRateLimit(key: string, windowSeconds: number): Promise<RateLimitEntry>;
  resetRateLimit(key: string): Promise<void>;
}
