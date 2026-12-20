"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldAlert,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  formatDurationAdjective,
  formatDurationHuman,
} from "@/lib/format";
import type { PublicVaultState, RevealVaultResponse } from "@/lib/types";
import { ConfirmModal } from "./ConfirmModal";
import { CountdownDisplay } from "./CountdownDisplay";
import { StatusBadge } from "./StatusBadge";

interface VaultClientProps {
  initialVault: PublicVaultState;
  justCreated: boolean;
}

export function VaultClient({ initialVault, justCreated }: VaultClientProps) {
  const [vault, setVault] = useState<PublicVaultState>(initialVault);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(
    () => initialVault.serverNow - Date.now()
  );
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    if (initialVault.status === "COUNTDOWN" && initialVault.unlockAt !== null) {
      return Math.max(0, initialVault.unlockAt - initialVault.serverNow);
    }
    return 0;
  });

  const [showCreatedBanner, setShowCreatedBanner] = useState(justCreated);
  const [linkCopied, setLinkCopied] = useState(false);

  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [secretVisible, setSecretVisible] = useState(true);
  const [secretCopied, setSecretCopied] = useState(false);

  const [abortModalOpen, setAbortModalOpen] = useState(false);
  const [aborting, setAborting] = useState(false);

  const [relocking, setRelocking] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);

  const revealInFlightRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const performRevealRef = useRef<() => Promise<void>>(async () => undefined);

  const applyVaultState = useCallback((next: PublicVaultState) => {
    const offset = next.serverNow - Date.now();
    setServerOffsetMs(offset);
    setVault(next);

    if (next.status === "COUNTDOWN" && next.unlockAt !== null) {
      setRemainingMs(Math.max(0, next.unlockAt - next.serverNow));
    } else {
      setRemainingMs(0);
    }
  }, []);

  const fetchVaultStatus = useCallback(async () => {
    try {
      const response = await fetch(`/api/vaults/${vault.id}`, {
        cache: "no-store",
      });
      if (response.status === 404) {
        setDeleted(true);
        return;
      }
      if (!response.ok) return;
      const data = (await response.json()) as PublicVaultState;
      applyVaultState(data);
    } catch {
      // Keep current synced state on transient network error
    }
  }, [vault.id, applyVaultState]);

  const performReveal = useCallback(async () => {
    if (revealInFlightRef.current || deleted) return;
    revealInFlightRef.current = true;
    setRevealing(true);
    setError(null);

    try {
      const response = await fetch(`/api/vaults/${vault.id}/reveal`, {
        method: "POST",
        cache: "no-store",
      });

      if (response.status === 404) {
        setDeleted(true);
        return;
      }

      if (response.status === 403) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
          serverNow?: number;
          unlockAt?: number | null;
          remainingMs?: number | null;
        } | null;

        if (
          typeof body?.serverNow === "number" &&
          typeof body?.unlockAt === "number"
        ) {
          const offset = body.serverNow - Date.now();
          setServerOffsetMs(offset);
          const remaining = Math.max(0, body.unlockAt - body.serverNow);
          setRemainingMs(remaining);
          setVault((prev) => ({
            ...prev,
            status: "COUNTDOWN",
            unlockAt: body.unlockAt ?? prev.unlockAt,
            serverNow: body.serverNow ?? prev.serverNow,
          }));

          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            revealInFlightRef.current = false;
            void performRevealRef.current();
          }, Math.max(150, remaining + 120));
          return;
        }

        setError(body?.error ?? "Cooling-off period has not elapsed yet.");
        await fetchVaultStatus();
        return;
      }

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(body?.error ?? "Unable to reveal vault secret.");
        return;
      }

      const data = (await response.json()) as RevealVaultResponse;
      setRevealedSecret(data.secret);
      setSecretVisible(true);
      applyVaultState({
        id: data.id,
        label: data.label,
        status: data.status,
        createdAt: data.createdAt,
        unlockAt: data.unlockAt,
        lockDurationSeconds: data.lockDurationSeconds,
        serverNow: data.serverNow,
      });
    } catch {
      setError("Network error while unlocking vault. Please retry.");
    } finally {
      setRevealing(false);
      revealInFlightRef.current = false;
    }
  }, [vault.id, deleted, applyVaultState, fetchVaultStatus]);

  useEffect(() => {
    performRevealRef.current = performReveal;
  }, [performReveal]);

  // Clean up any scheduled retry on unmount
  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }
    };
  }, []);

  // Auto-reveal if user opens/refreshes after countdown already expired
  useEffect(() => {
    if (
      !deleted &&
      vault.status === "UNLOCKED" &&
      revealedSecret === null &&
      !revealInFlightRef.current
    ) {
      void performReveal();
    }
  }, [deleted, vault.status, revealedSecret, performReveal]);

  // Synced live countdown loop using authoritative serverOffsetMs
  useEffect(() => {
    if (deleted || vault.status !== "COUNTDOWN" || vault.unlockAt === null) {
      return;
    }

    const tick = () => {
      const estimatedServerNow = Date.now() + serverOffsetMs;
      const nextRemaining = Math.max(0, vault.unlockAt! - estimatedServerNow);
      setRemainingMs(nextRemaining);

      if (nextRemaining === 0 && !revealInFlightRef.current) {
        void performReveal();
      }
    };

    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [deleted, vault.status, vault.unlockAt, serverOffsetMs, performReveal]);

  // Re-sync with server whenever the tab becomes visible again
  useEffect(() => {
    if (deleted || vault.status !== "COUNTDOWN") return;
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void fetchVaultStatus();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibility);
  }, [deleted, vault.status, fetchVaultStatus]);

  async function copyText(text: string): Promise<boolean> {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }

    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }

  async function handleCopyLink() {
    const cleanUrl = `${window.location.origin}/v/${vault.id}`;
    const ok = await copyText(cleanUrl);
    if (ok) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  }

  async function handleCopySecret() {
    if (revealedSecret === null) return;
    const ok = await copyText(revealedSecret);
    if (ok) {
      setSecretCopied(true);
      setTimeout(() => setSecretCopied(false), 2000);
    }
  }

  async function handleUnlockSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setUnlocking(true);

    try {
      const response = await fetch(`/api/vaults/${vault.id}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ password }),
      });

      const data = (await response.json().catch(() => null)) as
        | (PublicVaultState & { error?: string; retryAfterSeconds?: number })
        | null;

      if (!response.ok) {
        if (response.status === 429 && data?.retryAfterSeconds) {
          const minutes = Math.ceil(data.retryAfterSeconds / 60);
          setError(
            `${data.error ?? "Too many failed attempts."} Try again in about ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`
          );
        } else {
          setError(data?.error ?? "Invalid password.");
        }
        return;
      }

      if (data) {
        setPassword("");
        setShowPassword(false);
        setRevealedSecret(null);
        applyVaultState(data);
      }
    } catch {
      setError("Network error while verifying password. Please try again.");
    } finally {
      setUnlocking(false);
    }
  }

  async function handleConfirmAbort() {
    setAborting(true);
    setError(null);

    try {
      const response = await fetch(`/api/vaults/${vault.id}/abort`, {
        method: "POST",
        cache: "no-store",
      });

      const data = (await response.json().catch(() => null)) as
        | (PublicVaultState & { error?: string })
        | null;

      if (!response.ok) {
        setError(data?.error ?? "Unable to abort countdown.");
        await fetchVaultStatus();
        return;
      }

      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      if (data) {
        setRevealedSecret(null);
        applyVaultState(data);
      }
      setAbortModalOpen(false);
    } catch {
      setError("Network error while aborting countdown.");
    } finally {
      setAborting(false);
    }
  }

  async function handleRelock() {
    setRelocking(true);
    setError(null);

    try {
      const response = await fetch(`/api/vaults/${vault.id}/relock`, {
        method: "POST",
        cache: "no-store",
      });

      const data = (await response.json().catch(() => null)) as
        | (PublicVaultState & { error?: string })
        | null;

      if (!response.ok) {
        setError(data?.error ?? "Unable to re-lock vault.");
        return;
      }

      if (data) {
        setRevealedSecret(null);
        setPassword("");
        applyVaultState(data);
      }
    } catch {
      setError("Network error while re-locking vault.");
    } finally {
      setRelocking(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    setError(null);

    try {
      const response = await fetch(`/api/vaults/${vault.id}`, {
        method: "DELETE",
        cache: "no-store",
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(data?.error ?? "Unable to delete vault.");
        return;
      }

      setRevealedSecret(null);
      setDeleteModalOpen(false);
      setDeleted(true);
    } catch {
      setError("Network error while deleting vault.");
    } finally {
      setDeleting(false);
    }
  }

  const durationText = formatDurationHuman(vault.lockDurationSeconds);
  const durationAdjective = formatDurationAdjective(vault.lockDurationSeconds);
  const ambientGlow =
    vault.status === "COUNTDOWN"
      ? "from-sky-500/12 via-indigo-500/5"
      : vault.status === "UNLOCKED"
        ? "from-emerald-500/12 via-teal-500/5"
        : "from-amber-500/10 via-zinc-500/5";

  if (deleted) {
    return (
      <div className="rounded-2xl border border-zinc-800/80 bg-[#11151d]/90 p-8 sm:p-10 text-center shadow-2xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-400">
          <Trash2 className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-zinc-100">
          Vault Permanently Deleted
        </h1>
        <p className="mt-2 text-sm text-zinc-400 max-w-sm mx-auto">
          The encrypted record has been removed from storage and can no longer
          be recovered.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-white transition"
        >
          Create a New Vault
        </Link>
      </div>
    );
  }

  return (
    <div className="relative space-y-4">
      <div
        className={`pointer-events-none absolute -inset-x-6 -top-12 h-56 rounded-full bg-gradient-to-b ${ambientGlow} to-transparent blur-3xl opacity-80`}
        aria-hidden="true"
      />

      {showCreatedBanner && (
        <div className="relative rounded-2xl border border-amber-500/30 bg-amber-500/8 p-4 sm:p-5 backdrop-blur">
          <button
            type="button"
            onClick={() => setShowCreatedBanner(false)}
            className="absolute right-3 top-3 rounded-lg p-1 text-amber-300/70 hover:bg-amber-500/15 hover:text-amber-200 transition"
            aria-label="Dismiss notice"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-start gap-3 pr-6">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-400" />
            <div className="space-y-3 flex-1">
              <div>
                <h2 className="text-sm font-semibold text-amber-100">
                  Vault created — save both this link and your password
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-amber-200/80">
                  This URL is unguessable and cannot be recovered. Without both
                  the link and the password, your secret is permanently
                  inaccessible.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3.5 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/25 transition"
              >
                {linkCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                    Copied Vault Link
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Vault Link
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="relative rounded-2xl border border-zinc-800/80 bg-[#11151d]/95 p-5 sm:p-8 shadow-2xl shadow-black/40 backdrop-blur">
        {/* Vault Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-800/80 pb-5">
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-mono tracking-wider text-zinc-500">
              <span className="uppercase">Vault ID</span> ·{" "}
              <span className="text-zinc-400">{vault.id.slice(0, 8)}…</span>
            </p>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-zinc-100 break-words">
              {vault.label ?? "Untitled Vault"}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <StatusBadge status={vault.status} />
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white transition"
              title="Copy Vault Link"
            >
              {linkCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy Link
                </>
              )}
            </button>
          </div>
        </div>

        {/* LOCKED STATE */}
        {vault.status === "LOCKED" && (
          <form onSubmit={handleUnlockSubmit} className="mt-6 space-y-5">
            <p className="text-sm leading-relaxed text-zinc-400">
              Enter your password to begin the mandatory{" "}
              <span className="font-medium text-zinc-200">{durationText}</span>{" "}
              server-enforced cooling-off countdown. Nothing is revealed until
              the timer reaches zero.
            </p>

            <div>
              <label
                htmlFor="unlock-password"
                className="block text-sm font-medium text-zinc-200 mb-1.5"
              >
                Vault Password
              </label>
              <div className="relative">
                <input
                  id="unlock-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Enter password to start countdown"
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950/70 pl-3.5 pr-10 py-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-500 hover:text-zinc-300 transition"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
              >
                <ShieldAlert className="h-4.5 w-4.5 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={unlocking}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-100 px-5 py-3 text-sm font-semibold text-zinc-950 hover:bg-white transition disabled:opacity-60"
            >
              {unlocking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  Start {durationAdjective} Countdown
                </>
              )}
            </button>
          </form>
        )}

        {/* COUNTDOWN STATE */}
        {vault.status === "COUNTDOWN" && vault.unlockAt !== null && (
          <div className="mt-6 space-y-5">
            <p className="text-sm leading-relaxed text-zinc-400">
              This vault is in its cooling-off period. Refreshing this page,
              switching devices, or changing your local clock cannot bypass the
              server-enforced timer.
            </p>

            <CountdownDisplay
              remainingMs={remainingMs}
              totalDurationSeconds={vault.lockDurationSeconds}
              unlockAt={vault.unlockAt}
            />

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
              >
                <ShieldAlert className="h-4.5 w-4.5 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            <div className="pt-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-xs text-zinc-500">
                {revealing
                  ? "Countdown reached zero — decrypting vault..."
                  : "Changed your mind? You can reset the lock at any time."}
              </p>

              <button
                type="button"
                onClick={() => setAbortModalOpen(true)}
                disabled={aborting || revealing}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-200 hover:bg-rose-500/20 hover:border-rose-500/50 transition disabled:opacity-50"
              >
                <Undo2 className="h-4 w-4" />
                Abort Countdown
              </button>
            </div>
          </div>
        )}

        {/* UNLOCKED STATE */}
        {vault.status === "UNLOCKED" && (
          <div className="mt-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-sm text-zinc-400 min-w-0">
                Countdown complete. Your decrypted secret is shown below.
              </p>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSecretVisible((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-white transition"
                >
                  {secretVisible ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Hide
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Show
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCopySecret}
                  disabled={revealedSecret === null}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20 transition disabled:opacity-50"
                >
                  {secretCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      Copied!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Secret
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-500/25 bg-zinc-950/80 p-5 sm:p-6">
              {revealing && revealedSecret === null ? (
                <div className="flex items-center justify-center gap-2.5 py-6 text-sm text-zinc-400">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
                  Decrypting secret...
                </div>
              ) : revealedSecret !== null ? (
                <pre
                  data-testid="revealed-secret"
                  className={`whitespace-pre-wrap break-words font-mono text-sm sm:text-base leading-relaxed text-zinc-100 transition ${
                    secretVisible ? "" : "blur-md select-none"
                  }`}
                >
                  {revealedSecret}
                </pre>
              ) : (
                <div className="flex flex-col items-center gap-3 py-4 text-center">
                  <p className="text-sm text-zinc-400">
                    {error ?? "Ready to reveal your vault."}
                  </p>
                  <button
                    type="button"
                    onClick={() => void performReveal()}
                    className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition"
                  >
                    Reveal Secret
                  </button>
                </div>
              )}
            </div>

            {error && revealedSecret !== null && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
              >
                <ShieldAlert className="h-4.5 w-4.5 shrink-0 mt-0.5 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={handleRelock}
                disabled={relocking || deleting}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-100 hover:bg-zinc-800 transition disabled:opacity-50"
              >
                {relocking ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Re-locking...
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4" />
                    Re-lock Vault
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setDeleteModalOpen(true)}
                disabled={relocking || deleting}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-sm font-semibold text-rose-200 hover:bg-rose-500/20 transition disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                Delete Vault
              </button>
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        open={abortModalOpen}
        title="Abort Countdown?"
        description={`This will immediately re-lock your vault and cancel the active timer. Next time, you will need to re-enter your password and wait a full ${durationText} again.`}
        confirmLabel="Yes, Abort & Re-lock"
        cancelLabel="Keep Counting Down"
        destructive={false}
        loading={aborting}
        onConfirm={() => void handleConfirmAbort()}
        onClose={() => setAbortModalOpen(false)}
      />

      <ConfirmModal
        open={deleteModalOpen}
        title="Permanently Delete Vault?"
        description="This action cannot be undone. The encrypted secret and all vault data will be permanently erased from storage."
        confirmLabel="Delete Permanently"
        cancelLabel="Cancel"
        destructive
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onClose={() => setDeleteModalOpen(false)}
      />
    </div>
  );
}
