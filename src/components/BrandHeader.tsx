import Link from "next/link";
import { ShieldCheck } from "lucide-react";

interface BrandHeaderProps {
  compact?: boolean;
}

export function BrandHeader({ compact = false }: BrandHeaderProps) {
  return (
    <header className="w-full max-w-2xl mx-auto px-4 sm:px-6 pt-8 pb-4 flex items-center justify-between">
      <Link
        href="/"
        className="group inline-flex items-center gap-2.5 focus:outline-none"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900/90 text-zinc-200 shadow-inner transition group-hover:border-zinc-700 group-hover:text-white">
          <ShieldCheck className="h-4.5 w-4.5" strokeWidth={1.8} />
        </span>
        <span className="flex flex-col leading-tight">
          <span className="text-sm font-semibold tracking-tight text-zinc-100">
            TimeVault
          </span>
          {!compact && (
            <span className="text-[11px] text-zinc-500">
              Time-locked encryption
            </span>
          )}
        </span>
      </Link>

      <Link
        href="/"
        className="text-xs font-medium text-zinc-400 hover:text-zinc-200 transition px-3 py-1.5 rounded-lg border border-transparent hover:border-zinc-800 hover:bg-zinc-900/70"
      >
        New Vault
      </Link>
    </header>
  );
}
