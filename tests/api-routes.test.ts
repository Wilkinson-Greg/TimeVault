import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as createVaultRoute } from "@/app/api/vaults/route";
import {
  DELETE as deleteVaultRoute,
  GET as getVaultRoute,
} from "@/app/api/vaults/[id]/route";
import { POST as abortRoute } from "@/app/api/vaults/[id]/abort/route";
import { POST as relockRoute } from "@/app/api/vaults/[id]/relock/route";
import { POST as revealRoute } from "@/app/api/vaults/[id]/reveal/route";
import { POST as unlockRoute } from "@/app/api/vaults/[id]/unlock/route";
import { resetStorageAdapter, setStorageAdapter } from "@/lib/storage";
import { FileStorageAdapter } from "@/lib/storage/file-adapter";

function makeJsonRequest(url: string, method: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "198.51.100.42",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("vault API route handlers", () => {
  let tmpDir: string;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T14:00:00.000Z"));

    process.env.VAULT_ENCRYPTION_KEY = "b".repeat(64);
    process.env.LOCK_DURATION_SECONDS = "15";

    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "timevault-api-"));
    setStorageAdapter(new FileStorageAdapter(path.join(tmpDir, "vaults.json")));
  });

  afterEach(async () => {
    vi.useRealTimers();
    resetStorageAdapter();
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("enforces Cache-Control: no-store, 403 premature reveal, abort, decrypt, relock, and delete", async () => {
    const createRes = await createVaultRoute(
      makeJsonRequest("http://localhost/api/vaults", "POST", {
        label: "API Test Vault",
        secret: "555-867-5309",
        password: "api-password-123",
        confirmPassword: "api-password-123",
      })
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get("cache-control")).toContain("no-store");

    const created = await createRes.json();
    expect(created.status).toBe("LOCKED");
    const params = Promise.resolve({ id: created.id as string });

    // GET never includes secret/ciphertext
    const getRes = await getVaultRoute(
      new Request(`http://localhost/api/vaults/${created.id}`),
      { params }
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("cache-control")).toContain("no-store");
    const getBody = await getRes.text();
    expect(getBody).not.toContain("555-867-5309");
    expect(getBody).not.toContain("ciphertext");

    // Wrong password -> 401
    const wrongRes = await unlockRoute(
      makeJsonRequest(
        `http://localhost/api/vaults/${created.id}/unlock`,
        "POST",
        { password: "wrong-password" }
      ),
      { params }
    );
    expect(wrongRes.status).toBe(401);
    expect(wrongRes.headers.get("cache-control")).toContain("no-store");

    // Correct password -> COUNTDOWN
    const unlockRes = await unlockRoute(
      makeJsonRequest(
        `http://localhost/api/vaults/${created.id}/unlock`,
        "POST",
        { password: "api-password-123" }
      ),
      { params }
    );
    expect(unlockRes.status).toBe(200);
    const unlockBody = await unlockRes.json();
    expect(unlockBody.status).toBe("COUNTDOWN");
    expect(unlockBody.unlockAt).toBe(Date.now() + 15_000);
    expect(JSON.stringify(unlockBody)).not.toContain("555-867-5309");

    // Reveal before expiry -> 403
    vi.advanceTimersByTime(10_000);
    const earlyReveal = await revealRoute(
      makeJsonRequest(`http://localhost/api/vaults/${created.id}/reveal`, "POST"),
      { params }
    );
    expect(earlyReveal.status).toBe(403);
    expect(earlyReveal.headers.get("cache-control")).toContain("no-store");
    expect(await earlyReveal.text()).not.toContain("555-867-5309");

    // Abort mid-countdown -> LOCKED
    const abortRes = await abortRoute(
      makeJsonRequest(`http://localhost/api/vaults/${created.id}/abort`, "POST"),
      { params }
    );
    expect(abortRes.status).toBe(200);
    expect(abortRes.headers.get("cache-control")).toContain("no-store");
    const aborted = await abortRes.json();
    expect(aborted.status).toBe("LOCKED");
    expect(aborted.unlockAt).toBeNull();

    // Restart countdown and wait full 15s
    const unlockAgain = await unlockRoute(
      makeJsonRequest(
        `http://localhost/api/vaults/${created.id}/unlock`,
        "POST",
        { password: "api-password-123" }
      ),
      { params }
    );
    expect(unlockAgain.status).toBe(200);
    vi.advanceTimersByTime(15_000);

    // Reveal after expiry -> 200 with plaintext secret
    const revealRes = await revealRoute(
      makeJsonRequest(`http://localhost/api/vaults/${created.id}/reveal`, "POST"),
      { params }
    );
    expect(revealRes.status).toBe(200);
    expect(revealRes.headers.get("cache-control")).toContain("no-store");
    const revealed = await revealRes.json();
    expect(revealed.status).toBe("UNLOCKED");
    expect(revealed.secret).toBe("555-867-5309");

    // Re-lock -> LOCKED
    const relockRes = await relockRoute(
      makeJsonRequest(`http://localhost/api/vaults/${created.id}/relock`, "POST"),
      { params }
    );
    expect(relockRes.status).toBe(200);
    const relocked = await relockRes.json();
    expect(relocked.status).toBe("LOCKED");
    expect(relocked.unlockAt).toBeNull();

    // Unlock and expire, then DELETE
    await unlockRoute(
      makeJsonRequest(
        `http://localhost/api/vaults/${created.id}/unlock`,
        "POST",
        { password: "api-password-123" }
      ),
      { params }
    );
    vi.advanceTimersByTime(15_000);

    const deleteRes = await deleteVaultRoute(
      makeJsonRequest(`http://localhost/api/vaults/${created.id}`, "DELETE"),
      { params }
    );
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.headers.get("cache-control")).toContain("no-store");
    expect(await deleteRes.json()).toEqual({ deleted: true });

    // Confirm 404 after deletion
    const afterDelete = await getVaultRoute(
      new Request(`http://localhost/api/vaults/${created.id}`),
      { params }
    );
    expect(afterDelete.status).toBe(404);
  });
});
