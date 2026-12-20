import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { getUpstashCredentials, hasUpstashConfig } from "@/lib/config";
import {
  decryptSecret,
  encryptSecret,
  generateVaultId,
  hashPassword,
  isValidVaultId,
  verifyPassword,
} from "@/lib/crypto";

describe("redis env var resolution", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("supports both UPSTASH_REDIS_REST_* and KV_REST_API_* credentials", () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    expect(hasUpstashConfig()).toBe(false);
    expect(getUpstashCredentials()).toBeNull();

    process.env.KV_REST_API_URL = "https://kv.example.upstash.io";
    process.env.KV_REST_API_TOKEN = "kv-token";
    expect(hasUpstashConfig()).toBe(true);
    expect(getUpstashCredentials()).toEqual({
      url: "https://kv.example.upstash.io",
      token: "kv-token",
    });

    process.env.UPSTASH_REDIS_REST_URL = "https://upstash.example.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash-token";
    expect(getUpstashCredentials()).toEqual({
      url: "https://upstash.example.io",
      token: "upstash-token",
    });
  });
});

describe("crypto utilities", () => {
  it("generates unique, valid URL-safe vault IDs", () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateVaultId()));
    expect(ids.size).toBe(50);
    for (const id of ids) {
      expect(isValidVaultId(id)).toBe(true);
    }
    expect(isValidVaultId("short")).toBe(false);
    expect(isValidVaultId("../etc/passwd")).toBe(false);
  });

  it("encrypts and decrypts secrets round-trip with AES-256-GCM", () => {
    const key = crypto.randomBytes(32);
    const vaultId = generateVaultId();
    const plaintext = "+1-555-0199\nBackup note: line 2\nCode: 8492-X";

    const encrypted = encryptSecret(plaintext, vaultId, key);
    expect(encrypted.ciphertext).not.toContain("+1-555-0199");
    expect(encrypted.iv.length).toBeGreaterThan(0);
    expect(encrypted.authTag.length).toBeGreaterThan(0);

    const decrypted = decryptSecret(encrypted, vaultId, key);
    expect(decrypted).toBe(plaintext);
  });

  it("uses unique IVs for repeated encryptions of the same secret", () => {
    const key = crypto.randomBytes(32);
    const vaultId = generateVaultId();
    const first = encryptSecret("same-secret", vaultId, key);
    const second = encryptSecret("same-secret", vaultId, key);

    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it("rejects decryption when AAD (vaultId) does not match", () => {
    const key = crypto.randomBytes(32);
    const encrypted = encryptSecret("sensitive", "vault-id-one-123456", key);

    expect(() =>
      decryptSecret(encrypted, "vault-id-two-123456", key)
    ).toThrow();
  });

  it("rejects decryption when ciphertext or authTag is tampered", () => {
    const key = crypto.randomBytes(32);
    const vaultId = "vault-id-tamper-123456";
    const encrypted = encryptSecret("sensitive", vaultId, key);
    const tamperedTag = Buffer.from(encrypted.authTag, "base64url");
    tamperedTag[0] ^= 0xff;

    expect(() =>
      decryptSecret(
        {
          ...encrypted,
          authTag: tamperedTag.toString("base64url"),
        },
        vaultId,
        key
      )
    ).toThrow();
  });

  it("hashes passwords with scrypt and verifies with constant-time comparison", async () => {
    const hash = await hashPassword("correct-horse-battery");
    expect(hash.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(hash).not.toContain("correct-horse-battery");

    expect(await verifyPassword("correct-horse-battery", hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
    expect(await verifyPassword("correct-horse-battery", "bad-format")).toBe(
      false
    );
  });
});
