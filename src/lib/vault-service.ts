import { z } from "zod";
import {
  getLockDurationSeconds,
  MAX_LABEL_LENGTH,
  MAX_PASSWORD_LENGTH,
  MAX_SECRET_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "./config";
import {
  decryptSecret,
  encryptSecret,
  generateVaultId,
  hashPassword,
  isValidVaultId,
  verifyPassword,
} from "./crypto";
import {
  checkUnlockRateLimit,
  clearUnlockRateLimit,
  recordFailedUnlockAttempt,
} from "./rate-limit";
import { getStorageAdapter } from "./storage";
import type {
  PublicVaultState,
  RevealVaultResponse,
  VaultRecord,
  VaultStatus,
} from "./types";

export class VaultServiceError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;
  readonly meta?: Record<string, unknown>;

  constructor(
    status: number,
    message: string,
    options?: { retryAfterSeconds?: number; meta?: Record<string, unknown> }
  ) {
    super(message);
    this.name = "VaultServiceError";
    this.status = status;
    this.retryAfterSeconds = options?.retryAfterSeconds;
    this.meta = options?.meta;
  }
}

export const createVaultSchema = z
  .object({
    label: z
      .string()
      .trim()
      .max(MAX_LABEL_LENGTH, `Label must be ${MAX_LABEL_LENGTH} characters or fewer.`)
      .optional()
      .transform((val) => (val && val.length > 0 ? val : null)),
    secret: z
      .string()
      .min(1, "Secret data is required.")
      .max(
        MAX_SECRET_LENGTH,
        `Secret data must be ${MAX_SECRET_LENGTH.toLocaleString()} characters or fewer.`
      ),
    password: z
      .string()
      .min(
        MIN_PASSWORD_LENGTH,
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
      )
      .max(MAX_PASSWORD_LENGTH, "Password is too long."),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const unlockVaultSchema = z.object({
  password: z.string().min(1, "Password is required.").max(MAX_PASSWORD_LENGTH),
});

function computeEffectiveStatus(
  record: VaultRecord,
  serverNow: number
): VaultStatus {
  if (
    record.status === "COUNTDOWN" &&
    record.unlockAt !== null &&
    serverNow >= record.unlockAt
  ) {
    return "UNLOCKED";
  }
  return record.status;
}

export function toPublicVaultState(
  record: VaultRecord,
  serverNow: number = Date.now()
): PublicVaultState {
  return {
    id: record.id,
    label: record.label,
    status: computeEffectiveStatus(record, serverNow),
    createdAt: record.createdAt,
    unlockAt: record.unlockAt,
    lockDurationSeconds: record.lockDurationSeconds,
    serverNow,
  };
}

async function requireVault(id: string): Promise<VaultRecord> {
  if (!isValidVaultId(id)) {
    throw new VaultServiceError(404, "Vault not found.");
  }

  const record = await getStorageAdapter().getVault(id);
  if (!record) {
    throw new VaultServiceError(404, "Vault not found.");
  }

  return record;
}

export async function createVault(
  input: z.input<typeof createVaultSchema>
): Promise<PublicVaultState> {
  const parsed = createVaultSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    throw new VaultServiceError(
      400,
      firstIssue?.message ?? "Invalid vault input."
    );
  }

  const id = generateVaultId();
  const lockDurationSeconds = getLockDurationSeconds();
  const encrypted = encryptSecret(parsed.data.secret, id);
  const passwordHash = await hashPassword(parsed.data.password);
  const now = Date.now();

  const record: VaultRecord = {
    id,
    label: parsed.data.label ?? null,
    status: "LOCKED",
    passwordHash,
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    createdAt: now,
    unlockAt: null,
    lockDurationSeconds,
  };

  await getStorageAdapter().saveVault(record);
  return toPublicVaultState(record, now);
}

export async function getPublicVaultState(
  id: string
): Promise<PublicVaultState | null> {
  if (!isValidVaultId(id)) {
    return null;
  }

  const record = await getStorageAdapter().getVault(id);
  if (!record) {
    return null;
  }

  return toPublicVaultState(record, Date.now());
}

export async function startVaultCountdown(
  id: string,
  password: string,
  clientIp: string
): Promise<PublicVaultState> {
  const record = await requireVault(id);
  const now = Date.now();

  if (record.status !== "LOCKED") {
    return toPublicVaultState(record, now);
  }

  const rateLimit = await checkUnlockRateLimit(id, clientIp);
  if (!rateLimit.allowed) {
    throw new VaultServiceError(
      429,
      "Too many failed attempts. Please wait before trying again.",
      { retryAfterSeconds: rateLimit.retryAfterSeconds }
    );
  }

  const isValid = await verifyPassword(password, record.passwordHash);
  if (!isValid) {
    const updatedLimit = await recordFailedUnlockAttempt(id, clientIp);
    if (!updatedLimit.allowed) {
      throw new VaultServiceError(
        429,
        "Too many failed attempts. Please wait before trying again.",
        { retryAfterSeconds: updatedLimit.retryAfterSeconds }
      );
    }
    throw new VaultServiceError(401, "Invalid password.");
  }

  await clearUnlockRateLimit(id, clientIp);

  const lockDurationSeconds = getLockDurationSeconds();
  const unlockNow = Date.now();
  const updated: VaultRecord = {
    ...record,
    status: "COUNTDOWN",
    unlockAt: unlockNow + lockDurationSeconds * 1000,
    lockDurationSeconds,
  };

  await getStorageAdapter().saveVault(updated);
  return toPublicVaultState(updated, unlockNow);
}

export async function abortVaultCountdown(
  id: string
): Promise<PublicVaultState> {
  const record = await requireVault(id);

  if (record.status !== "COUNTDOWN") {
    throw new VaultServiceError(
      409,
      "Vault is not currently in a countdown."
    );
  }

  const updated: VaultRecord = {
    ...record,
    status: "LOCKED",
    unlockAt: null,
  };

  await getStorageAdapter().saveVault(updated);
  return toPublicVaultState(updated, Date.now());
}

export async function revealVaultSecret(
  id: string
): Promise<RevealVaultResponse> {
  const record = await requireVault(id);
  const serverNow = Date.now();

  if (record.status === "LOCKED") {
    throw new VaultServiceError(
      403,
      "Vault is locked. Enter the password to start the cooling-off countdown."
    );
  }

  if (record.unlockAt === null || serverNow < record.unlockAt) {
    const remainingMs =
      record.unlockAt !== null ? Math.max(0, record.unlockAt - serverNow) : null;
    throw new VaultServiceError(
      403,
      "Cooling-off period has not elapsed yet.",
      {
        meta: {
          serverNow,
          unlockAt: record.unlockAt,
          remainingMs,
        },
      }
    );
  }

  if (record.status === "COUNTDOWN") {
    const transitioned: VaultRecord = {
      ...record,
      status: "UNLOCKED",
    };
    await getStorageAdapter().saveVault(transitioned);
    const secret = decryptSecret(
      {
        ciphertext: transitioned.ciphertext,
        iv: transitioned.iv,
        authTag: transitioned.authTag,
      },
      transitioned.id
    );
    return {
      ...toPublicVaultState(transitioned, serverNow),
      secret,
    };
  }

  const secret = decryptSecret(
    {
      ciphertext: record.ciphertext,
      iv: record.iv,
      authTag: record.authTag,
    },
    record.id
  );
  return {
    ...toPublicVaultState(record, serverNow),
    secret,
  };
}

export async function relockVault(id: string): Promise<PublicVaultState> {
  const record = await requireVault(id);
  const updated: VaultRecord = {
    ...record,
    status: "LOCKED",
    unlockAt: null,
  };

  await getStorageAdapter().saveVault(updated);
  return toPublicVaultState(updated, Date.now());
}

export async function deleteVault(id: string): Promise<{ deleted: true }> {
  const record = await requireVault(id);
  const serverNow = Date.now();
  const effectiveStatus = computeEffectiveStatus(record, serverNow);

  if (effectiveStatus !== "UNLOCKED") {
    throw new VaultServiceError(
      403,
      "Vault can only be deleted after the cooling-off countdown has elapsed."
    );
  }

  await getStorageAdapter().deleteVault(id);
  return { deleted: true };
}
