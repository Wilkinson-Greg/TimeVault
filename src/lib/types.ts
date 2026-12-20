export type VaultStatus = "LOCKED" | "COUNTDOWN" | "UNLOCKED";

export interface VaultRecord {
  id: string;
  label: string | null;
  status: VaultStatus;
  passwordHash: string;
  ciphertext: string;
  iv: string;
  authTag: string;
  createdAt: number;
  unlockAt: number | null;
  lockDurationSeconds: number;
}

export interface PublicVaultState {
  id: string;
  label: string | null;
  status: VaultStatus;
  createdAt: number;
  unlockAt: number | null;
  lockDurationSeconds: number;
  serverNow: number;
}

export interface RevealVaultResponse extends PublicVaultState {
  secret: string;
}

export interface CreateVaultResult {
  vault: PublicVaultState;
}
