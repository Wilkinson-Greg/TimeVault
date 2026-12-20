import { hasUpstashConfig, warnLocalStorageInProduction } from "../config";
import { FileStorageAdapter } from "./file-adapter";
import { RedisStorageAdapter } from "./redis-adapter";
import type { StorageAdapter } from "./types";

let activeAdapter: StorageAdapter | null = null;

export function getStorageAdapter(): StorageAdapter {
  if (activeAdapter) {
    return activeAdapter;
  }

  if (hasUpstashConfig()) {
    activeAdapter = new RedisStorageAdapter();
  } else {
    warnLocalStorageInProduction();
    activeAdapter = new FileStorageAdapter();
  }

  return activeAdapter;
}

export function setStorageAdapter(adapter: StorageAdapter | null): void {
  activeAdapter = adapter;
}

export function resetStorageAdapter(): void {
  activeAdapter = null;
}
