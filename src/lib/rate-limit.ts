import crypto from "node:crypto";
import {
  MAX_PASSWORD_ATTEMPTS,
  RATE_LIMIT_WINDOW_SECONDS,
} from "./config";
import { getStorageAdapter } from "./storage";

export interface RateLimitCheckResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
}

function buildKey(vaultId: string, clientIp: string): string {
  const ipHash = crypto
    .createHash("sha256")
    .update(clientIp)
    .digest("hex")
    .slice(0, 16);
  return `unlock:${vaultId}:${ipHash}`;
}

export async function checkUnlockRateLimit(
  vaultId: string,
  clientIp: string
): Promise<RateLimitCheckResult> {
  const entry = await getStorageAdapter().getRateLimit(
    buildKey(vaultId, clientIp)
  );
  if (!entry) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remainingAttempts: MAX_PASSWORD_ATTEMPTS,
    };
  }

  if (entry.count >= MAX_PASSWORD_ATTEMPTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((entry.resetAt - Date.now()) / 1000)
    );
    return {
      allowed: false,
      retryAfterSeconds,
      remainingAttempts: 0,
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_PASSWORD_ATTEMPTS - entry.count),
  };
}

export async function recordFailedUnlockAttempt(
  vaultId: string,
  clientIp: string
): Promise<RateLimitCheckResult> {
  const entry = await getStorageAdapter().incrementRateLimit(
    buildKey(vaultId, clientIp),
    RATE_LIMIT_WINDOW_SECONDS
  );

  if (entry.count >= MAX_PASSWORD_ATTEMPTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((entry.resetAt - Date.now()) / 1000)
    );
    return {
      allowed: false,
      retryAfterSeconds,
      remainingAttempts: 0,
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, MAX_PASSWORD_ATTEMPTS - entry.count),
  };
}

export async function clearUnlockRateLimit(
  vaultId: string,
  clientIp: string
): Promise<void> {
  await getStorageAdapter().resetRateLimit(buildKey(vaultId, clientIp));
}
