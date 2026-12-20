"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  ShieldAlert,
} from "lucide-react";
import {
  MAX_LABEL_LENGTH,
  MAX_SECRET_LENGTH,
  MIN_PASSWORD_LENGTH,
} from "@/lib/config-client";
import { formatDurationHuman } from "@/lib/format";

interface CreateVaultFormProps {
  lockDurationSeconds: number;
}

export function CreateVaultForm({ lockDurationSeconds }: CreateVaultFormProps) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [secret, setSecret] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const durationText = formatDurationHuman(lockDurationSeconds);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!secret.trim()) {
      setError("Please enter the secret data you want to lock.");
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/vaults", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: label.trim() || undefined,
          secret,
          password,
          confirmPassword,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        id?: string;
        error?: string;
      } | null;

      if (!response.ok || !data?.id) {
        setError(data?.error ?? "Unable to create vault. Please try again.");
        setSubmitting(false);
        return;
      }

      router.push(`/v/${data.id}?created=1`);
    } catch {
      setError("Network error while creating your vault. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-zinc-800/80 bg-[#11151d]/90 p-5 sm:p-8 shadow-2xl shadow-black/40 backdrop-blur"
    >
      <div className="mb-6 flex items-center gap-2.5 rounded-xl border border-sky-500/20 bg-sky-500/8 px-3.5 py-2.5 text-xs text-sky-200/90">
        <Clock className="h-4 w-4 shrink-0 text-sky-400" strokeWidth={1.9} />
        <span>
          Enforced cooling-off period:{" "}
          <strong className="font-semibold text-sky-100">{durationText}</strong>{" "}
          after entering the correct password.
        </span>
      </div>

      <div className="space-y-5">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="vault-label"
              className="text-sm font-medium text-zinc-200"
            >
              Label / Title{" "}
              <span className="font-normal text-zinc-500">(optional)</span>
            </label>
            <span className="text-[11px] font-mono text-zinc-500">
              {label.length}/{MAX_LABEL_LENGTH}
            </span>
          </div>
          <input
            id="vault-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={MAX_LABEL_LENGTH}
            placeholder="e.g., Emergency Phone Number"
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20 transition"
          />
          <p className="mt-1.5 text-xs text-zinc-500">
            Visible while locked so you know what this vault holds. Do not put
            sensitive text here.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="vault-secret"
              className="text-sm font-medium text-zinc-200"
            >
              Secret Data
            </label>
            <span className="text-[11px] font-mono text-zinc-500">
              {secret.length.toLocaleString()}/
              {MAX_SECRET_LENGTH.toLocaleString()}
            </span>
          </div>
          <textarea
            id="vault-secret"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            maxLength={MAX_SECRET_LENGTH}
            required
            rows={4}
            placeholder="Phone number, recovery code, private note..."
            className="w-full rounded-xl border border-zinc-800 bg-zinc-950/70 px-3.5 py-2.5 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 placeholder:font-sans focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20 transition resize-y min-h-[112px]"
          />
          <p className="mt-1.5 text-xs text-zinc-500">
            Encrypted on the server with AES-256-GCM before being stored.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="vault-password"
              className="block text-sm font-medium text-zinc-200 mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="vault-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={MIN_PASSWORD_LENGTH}
                autoComplete="new-password"
                placeholder={`Min. ${MIN_PASSWORD_LENGTH} characters`}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950/70 pl-3.5 pr-10 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20 transition"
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

          <div>
            <label
              htmlFor="vault-confirm-password"
              className="block text-sm font-medium text-zinc-200 mb-1.5"
            >
              Confirm Password
            </label>
            <div className="relative">
              <input
                id="vault-confirm-password"
                type={showConfirm ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
                placeholder="Re-enter password"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950/70 pl-3.5 pr-10 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none focus:ring-2 focus:ring-sky-500/20 transition"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-zinc-500 hover:text-zinc-300 transition"
                aria-label={
                  showConfirm ? "Hide confirm password" : "Show confirm password"
                }
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200"
        >
          <ShieldAlert className="h-4.5 w-4.5 shrink-0 mt-0.5 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-100 px-5 py-3 text-sm font-semibold text-zinc-950 shadow-sm transition hover:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-300/40 disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Sealing Vault...
          </>
        ) : (
          <>
            <Lock className="h-4 w-4" />
            Lock in TimeVault
          </>
        )}
      </button>
    </form>
  );
}
