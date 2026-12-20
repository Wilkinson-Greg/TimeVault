import { Redis } from "@upstash/redis";
import { getUpstashCredentials } from "../config";
import type { VaultRecord } from "../types";
import type { RateLimitEntry, StorageAdapter } from "./types";

const VAULT_PREFIX = "timevault:vault:";
const RATE_LIMIT_PREFIX = "timevault:rl:";

export class RedisStorageAdapter implements StorageAdapter {
  private client: Redis | null = null;

  private getClient(): Redis {
    if (!this.client) {
      const credentials = getUpstashCredentials();
      if (!credentials) {
        throw new Error(
          "Upstash Redis REST credentials are not configured (expected UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN)."
        );
      }
      this.client = new Redis({
        url: credentials.url,
        token: credentials.token,
      });
    }
    return this.client;
  }

  async getVault(id: string): Promise<VaultRecord | null> {
    const record = await this.getClient().get<VaultRecord>(
      `${VAULT_PREFIX}${id}`
    );
    return record ?? null;
  }

  async saveVault(record: VaultRecord): Promise<void> {
    await this.getClient().set(`${VAULT_PREFIX}${record.id}`, record);
  }

  async deleteVault(id: string): Promise<boolean> {
    const deleted = await this.getClient().del(`${VAULT_PREFIX}${id}`);
    return deleted > 0;
  }

  async getRateLimit(key: string): Promise<RateLimitEntry | null> {
    const redisKey = `${RATE_LIMIT_PREFIX}${key}`;
    const redis = this.getClient();
    const countRaw = await redis.get<number | string>(redisKey);
    const count = Number(countRaw ?? 0);
    if (!Number.isFinite(count) || count <= 0) {
      return null;
    }

    const ttlSeconds = await redis.ttl(redisKey);
    const remainingSeconds = ttlSeconds > 0 ? ttlSeconds : 0;
    return {
      count,
      resetAt: Date.now() + remainingSeconds * 1000,
    };
  }

  async incrementRateLimit(
    key: string,
    windowSeconds: number
  ): Promise<RateLimitEntry> {
    const redisKey = `${RATE_LIMIT_PREFIX}${key}`;
    const redis = this.getClient();
    const count = await redis.incr(redisKey);

    let ttlSeconds = windowSeconds;
    if (count === 1) {
      await redis.expire(redisKey, windowSeconds);
    } else {
      const currentTtl = await redis.ttl(redisKey);
      if (currentTtl < 0) {
        await redis.expire(redisKey, windowSeconds);
      } else {
        ttlSeconds = currentTtl;
      }
    }

    return {
      count,
      resetAt: Date.now() + ttlSeconds * 1000,
    };
  }

  async resetRateLimit(key: string): Promise<void> {
    await this.getClient().del(`${RATE_LIMIT_PREFIX}${key}`);
  }
}
