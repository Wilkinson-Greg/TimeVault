import { Lock, LockOpen, Timer } from "lucide-react";
import type { VaultStatus } from "@/lib/types";

interface StatusBadgeProps {
  status: VaultStatus;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  if (status === "LOCKED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300">
        <Lock className="h-3.5 w-3.5" strokeWidth={2} />
        Locked
      </span>
    );
  }

  if (status === "COUNTDOWN") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-65" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-sky-400" />
        </span>
        <Timer className="h-3.5 w-3.5" strokeWidth={2} />
        Cooling Off
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300">
      <LockOpen className="h-3.5 w-3.5" strokeWidth={2} />
      Unlocked
    </span>
  );
}
