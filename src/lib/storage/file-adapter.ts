import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { VaultRecord } from "../types";
import type { RateLimitEntry, StorageAdapter } from "./types";

interface LocalStoreFile {
  vaults: Record<string, VaultRecord>;
}

const DEFAULT_STORE_PATH = path.join(process.cwd(), ".local-vaults.json");

export class FileStorageAdapter implements StorageAdapter {
  private readonly filePath: string;
  private readonly rateLimits = new Map<string, RateLimitEntry>();
  private writeChain: Promise<void> = Promise.resolve();

  constructor(filePath?: string) {
    this.filePath = filePath ?? process.env.LOCAL_VAULTS_PATH ?? DEFAULT_STORE_PATH;
  }

  private async readStore(): Promise<LocalStoreFile> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<LocalStoreFile>;
      if (parsed && typeof parsed === "object" && parsed.vaults) {
        return { vaults: parsed.vaults };
      }
      return { vaults: {} };
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "ENOENT") {
        return { vaults: {} };
      }
      throw error;
    }
  }

  private async writeStore(store: LocalStoreFile): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });

    const tmpPath = `${this.filePath}.${process.pid}.${crypto.randomBytes(6).toString("hex")}.tmp`;
    const serialized = JSON.stringify(store, null, 2);

    await fs.writeFile(tmpPath, serialized, "utf8");
    try {
      await fs.rename(tmpPath, this.filePath);
    } catch (error) {
      const err = error as NodeJS.ErrnoException;
      if (err.code === "EPERM" || err.code === "EBUSY" || err.code === "EEXIST") {
        await fs.copyFile(tmpPath, this.filePath);
        await fs.unlink(tmpPath).catch(() => undefined);
      } else {
        await fs.unlink(tmpPath).catch(() => undefined);
        throw error;
      }
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.writeChain.then(task, task);
    this.writeChain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  async getVault(id: string): Promise<VaultRecord | null> {
    const store = await this.readStore();
    return store.vaults[id] ?? null;
  }

  async saveVault(record: VaultRecord): Promise<void> {
    await this.enqueue(async () => {
      const store = await this.readStore();
      store.vaults[record.id] = record;
      await this.writeStore(store);
    });
  }

  async deleteVault(id: string): Promise<boolean> {
    return this.enqueue(async () => {
      const store = await this.readStore();
      if (!(id in store.vaults)) {
        return false;
      }
      delete store.vaults[id];
      await this.writeStore(store);
      return true;
    });
  }

  async getRateLimit(key: string): Promise<RateLimitEntry | null> {
    const entry = this.rateLimits.get(key);
    if (!entry) return null;
    if (Date.now() >= entry.resetAt) {
      this.rateLimits.delete(key);
      return null;
    }
    return { ...entry };
  }

  async incrementRateLimit(
    key: string,
    windowSeconds: number
  ): Promise<RateLimitEntry> {
    const now = Date.now();
    const existing = this.rateLimits.get(key);
    if (!existing || now >= existing.resetAt) {
      const fresh: RateLimitEntry = {
        count: 1,
        resetAt: now + windowSeconds * 1000,
      };
      this.rateLimits.set(key, fresh);
      return { ...fresh };
    }

    existing.count += 1;
    this.rateLimits.set(key, existing);
    return { ...existing };
  }

  async resetRateLimit(key: string): Promise<void> {
    this.rateLimits.delete(key);
  }
}
