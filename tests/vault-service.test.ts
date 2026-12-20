import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FileStorageAdapter } from "@/lib/storage/file-adapter";
import { resetStorageAdapter, setStorageAdapter } from "@/lib/storage";
import {
  abortVaultCountdown,
  createVault,
  deleteVault,
  getPublicVaultState,
  relockVault,
  revealVaultSecret,
  startVaultCountdown,
  VaultServiceError,
} from "@/lib/vault-service";

describe("vault service state machine", () => {
  let tmpDir: string;
  let storePath: string;
  let adapter: FileStorageAdapter;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T12:00:00.000Z"));

    process.env.VAULT_ENCRYPTION_KEY = "a".repeat(64);
    process.env.LOCK_DURATION_SECONDS = "60";

    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "timevault-test-"));
    storePath = path.join(tmpDir, "vaults.json");
    adapter = new FileStorageAdapter(storePath);
    setStorageAdapter(adapter);
  });

  afterEach(async () => {
    vi.useRealTimers();
    resetStorageAdapter();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("stores encrypted ciphertext in LOCKED state without exposing secret or hash", async () => {
    const secret = "Emergency contact: +1-555-0142";
    const created = await createVault({
      label: "Emergency Phone",
      secret,
      password: "strong-password-1",
      confirmPassword: "strong-password-1",
    });

    expect(created.status).toBe("LOCKED");
    expect(created.unlockAt).toBeNull();
    expect(created.label).toBe("Emergency Phone");
    expect(JSON.stringify(created)).not.toContain(secret);
    expect("ciphertext" in created).toBe(false);
    expect("passwordHash" in created).toBe(false);

    const rawFile = await fs.readFile(storePath, "utf8");
    expect(rawFile).not.toContain(secret);
    expect(rawFile).not.toContain("strong-password-1");
  });

  it("rejects wrong passwords and applies rate limiting after repeated failures", async () => {
    const created = await createVault({
      label: "Test",
      secret: "top-secret",
      password: "right-password",
      confirmPassword: "right-password",
    });

    for (let i = 0; i < 4; i++) {
      await expect(
        startVaultCountdown(created.id, "wrong-password", "203.0.113.10")
      ).rejects.toMatchObject({
        status: 401,
        message: "Invalid password.",
      });
    }

    await expect(
      startVaultCountdown(created.id, "wrong-password", "203.0.113.10")
    ).rejects.toMatchObject({
      status: 429,
    });

    // Still rate limited even with correct password until window expires
    await expect(
      startVaultCountdown(created.id, "right-password", "203.0.113.10")
    ).rejects.toMatchObject({
      status: 429,
    });

    // After rate limit window expires, correct password succeeds
    vi.advanceTimersByTime(15 * 60 * 1000 + 1000);
    const countdown = await startVaultCountdown(
      created.id,
      "right-password",
      "203.0.113.10"
    );
    expect(countdown.status).toBe("COUNTDOWN");
    expect(countdown.unlockAt).toBe(Date.now() + 60_000);
  });

  it("blocks reveal with 403 while LOCKED or before unlockAt", async () => {
    const created = await createVault({
      label: "Locked Note",
      secret: "never-leak-early",
      password: "my-password",
      confirmPassword: "my-password",
    });

    await expect(revealVaultSecret(created.id)).rejects.toMatchObject({
      status: 403,
    });

    const countdown = await startVaultCountdown(
      created.id,
      "my-password",
      "127.0.0.1"
    );
    expect(countdown.status).toBe("COUNTDOWN");
    expect(JSON.stringify(countdown)).not.toContain("never-leak-early");

    // 59 seconds later: still 1 second remaining -> MUST return 403
    vi.advanceTimersByTime(59_000);
    try {
      await revealVaultSecret(created.id);
      expect.fail("Expected premature reveal to throw 403");
    } catch (error) {
      expect(error).toBeInstanceOf(VaultServiceError);
      expect((error as VaultServiceError).status).toBe(403);
      expect(JSON.stringify(error)).not.toContain("never-leak-early");
    }
  });

  it("resets to LOCKED on abort and requires password re-entry for a fresh full countdown", async () => {
    const created = await createVault({
      label: "Abort Test",
      secret: "secret-data",
      password: "vault-password",
      confirmPassword: "vault-password",
    });

    const firstStart = await startVaultCountdown(
      created.id,
      "vault-password",
      "127.0.0.1"
    );
    const firstUnlockAt = firstStart.unlockAt!;

    // Wait halfway and abort
    vi.advanceTimersByTime(30_000);
    const aborted = await abortVaultCountdown(created.id);
    expect(aborted.status).toBe("LOCKED");
    expect(aborted.unlockAt).toBeNull();

    // Even after the original unlockAt passes, vault must stay LOCKED and reject reveal
    vi.advanceTimersByTime(40_000);
    const status = await getPublicVaultState(created.id);
    expect(status?.status).toBe("LOCKED");
    await expect(revealVaultSecret(created.id)).rejects.toMatchObject({
      status: 403,
    });

    // Wrong password rejected after abort
    await expect(
      startVaultCountdown(created.id, "bad-password", "127.0.0.1")
    ).rejects.toMatchObject({ status: 401 });

    // Correct password starts a fresh full 60s countdown
    const secondStart = await startVaultCountdown(
      created.id,
      "vault-password",
      "127.0.0.1"
    );
    expect(secondStart.status).toBe("COUNTDOWN");
    expect(secondStart.unlockAt).toBe(Date.now() + 60_000);
    expect(secondStart.unlockAt).toBeGreaterThan(firstUnlockAt);
  });

  it("reveals secret only after timer expires, supports relock and permanent delete", async () => {
    const created = await createVault({
      label: "Full Lifecycle",
      secret: "recovery-code-998877",
      password: "lifecycle-password",
      confirmPassword: "lifecycle-password",
    });

    // Cannot delete while LOCKED
    await expect(deleteVault(created.id)).rejects.toMatchObject({
      status: 403,
    });

    await startVaultCountdown(created.id, "lifecycle-password", "127.0.0.1");

    // Cannot delete during COUNTDOWN
    await expect(deleteVault(created.id)).rejects.toMatchObject({
      status: 403,
    });

    // Advance exactly to unlockAt
    vi.advanceTimersByTime(60_000);
    const revealed = await revealVaultSecret(created.id);
    expect(revealed.status).toBe("UNLOCKED");
    expect(revealed.secret).toBe("recovery-code-998877");

    // Re-lock resets back to LOCKED and blocks reveal
    const relocked = await relockVault(created.id);
    expect(relocked.status).toBe("LOCKED");
    expect(relocked.unlockAt).toBeNull();
    await expect(revealVaultSecret(created.id)).rejects.toMatchObject({
      status: 403,
    });

    // Unlock again, expire, and permanently delete
    await startVaultCountdown(created.id, "lifecycle-password", "127.0.0.1");
    vi.advanceTimersByTime(60_000);
    await expect(deleteVault(created.id)).resolves.toEqual({ deleted: true });
    expect(await getPublicVaultState(created.id)).toBeNull();
  });
});
