import crypto from "node:crypto";

const DEFAULT_LOCK_DURATION_SECONDS = 172800; // 48 hours
const HEX_KEY_REGEX = /^[0-9a-fA-F]{64}$/;

export const MAX_PASSWORD_ATTEMPTS = 5;
export const RATE_LIMIT_WINDOW_SECONDS = 15 * 60; // 15 minutes
export const MAX_LABEL_LENGTH = 80;
export const MAX_SECRET_LENGTH = 50_000;
export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 256;

let hasWarnedDevKey = false;
let hasWarnedLocalStorage = false;

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export function getLockDurationSeconds(): number {
  const raw = process.env.LOCK_DURATION_SECONDS?.trim();
  if (!raw) {
    return DEFAULT_LOCK_DURATION_SECONDS;
  }

  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 1) {
    throw new Error(
      "LOCK_DURATION_SECONDS must be a positive integer number of seconds."
    );
  }

  return parsed;
}

export function getLockDurationMs(): number {
  return getLockDurationSeconds() * 1000;
}

export function getEncryptionKey(): Buffer {
  const raw = process.env.VAULT_ENCRYPTION_KEY?.trim();

  if (raw) {
    if (!HEX_KEY_REGEX.test(raw)) {
      throw new Error(
        "VAULT_ENCRYPTION_KEY must be a 64-character hex string (32 bytes)."
      );
    }
    return Buffer.from(raw, "hex");
  }

  if (isProduction()) {
    throw new Error(
      "VAULT_ENCRYPTION_KEY is required in production. Generate a 32-byte hex key and set it in your environment."
    );
  }

  if (!hasWarnedDevKey) {
    hasWarnedDevKey = true;
    console.warn(
      "[TimeVault] VAULT_ENCRYPTION_KEY is not set. Using a deterministic dev-only fallback key. Never run in production without setting VAULT_ENCRYPTION_KEY."
    );
  }

  return crypto
    .createHash("sha256")
    .update("timevault-dev-only-key-do-not-use-in-production")
    .digest();
}

export function getUpstashCredentials(): { url: string; token: string } | null {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    return { url: upstashUrl, token: upstashToken };
  }

  const kvUrl = process.env.KV_REST_API_URL?.trim();
  const kvToken = process.env.KV_REST_API_TOKEN?.trim();
  if (kvUrl && kvToken) {
    return { url: kvUrl, token: kvToken };
  }

  return null;
}

export function hasUpstashConfig(): boolean {
  return getUpstashCredentials() !== null;
}

export function warnLocalStorageInProduction(): void {
  if (isProduction() && !hasWarnedLocalStorage && process.env.VERCEL) {
    hasWarnedLocalStorage = true;
    console.warn(
      "[TimeVault] Redis REST env vars (UPSTASH_REDIS_REST_URL/TOKEN or KV_REST_API_URL/TOKEN) are not configured in production on Vercel. Falling back to ephemeral local JSON file storage, which will not persist across serverless invocations."
    );
  }
}
