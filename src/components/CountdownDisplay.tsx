"use client";

import { useMemo } from "react";
import { formatCountdown } from "@/lib/format";

interface CountdownDisplayProps {
  remainingMs: number;
  totalDurationSeconds: number;
  unlockAt: number;
}

export function CountdownDisplay({
  remainingMs,
  totalDurationSeconds,
  unlockAt,
}: CountdownDisplayProps) {
  const totalMs = Math.max(1000, totalDurationSeconds * 1000);
  const progress = Math.min(100, Math.max(0, ((totalMs - remainingMs) / totalMs) * 100));
  const formatted = formatCountdown(remainingMs);

  const unlockLabel = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "medium",
      }).format(new Date(unlockAt));
    } catch {
      return new Date(unlockAt).toISOString();
    }
  }, [unlockAt]);

  return (
    <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/60 px-5 py-8 sm:px-8 sm:py-10 text-center">
      <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-sky-400/90">
        Time Remaining
      </p>

      <div
        className="mt-3 font-mono text-5xl sm:text-6xl font-semibold tracking-wider text-zinc-50 tabular-nums select-none"
        aria-live="polite"
        aria-atomic="true"
      >
        {formatted}
      </div>

      <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800/90">
        <div
          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-400 transition-[width] duration-200 ease-linear"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-1 text-xs text-zinc-500">
        <span>Synced with server clock</span>
        <span className="font-mono text-zinc-400">
          Unlocks {unlockLabel}
        </span>
      </div>
    </div>
  );
}
