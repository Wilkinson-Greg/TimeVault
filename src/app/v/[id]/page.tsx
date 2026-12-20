import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { Lock } from "lucide-react";
import { BrandHeader } from "@/components/BrandHeader";
import { VaultClient } from "@/components/VaultClient";
import { getPublicVaultState } from "@/lib/vault-service";

interface VaultPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}

async function VaultLoader({ params, searchParams }: VaultPageProps) {
  await connection();
  const { id } = await params;
  const query = await searchParams;
  const vault = await getPublicVaultState(id);

  if (!vault) {
    return (
      <div className="rounded-2xl border border-zinc-800/80 bg-[#11151d]/90 p-8 sm:p-10 text-center shadow-2xl">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-500">
          <Lock className="h-5 w-5" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-zinc-100">
          Vault Not Found
        </h1>
        <p className="mt-2 text-sm text-zinc-400 max-w-sm mx-auto">
          This vault link may be incorrect, or the vault has been permanently
          deleted.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-white transition"
        >
          Create a Vault
        </Link>
      </div>
    );
  }

  return <VaultClient initialVault={vault} justCreated={query.created === "1"} />;
}

function VaultSkeleton() {
  return (
    <div className="rounded-2xl border border-zinc-800/80 bg-[#11151d]/90 p-5 sm:p-8 animate-pulse space-y-6">
      <div className="flex justify-between items-start border-b border-zinc-800/80 pb-5">
        <div className="space-y-2">
          <div className="h-3 w-28 rounded bg-zinc-800/70" />
          <div className="h-7 w-56 rounded bg-zinc-800/60" />
        </div>
        <div className="h-6 w-20 rounded-full bg-zinc-800/70" />
      </div>
      <div className="h-16 rounded-xl bg-zinc-800/40" />
      <div className="h-12 rounded-xl bg-zinc-800/50" />
    </div>
  );
}

export default function VaultPage({ params, searchParams }: VaultPageProps) {
  return (
    <div className="relative min-h-full flex flex-col">
      <BrandHeader compact />
      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-16">
        <Suspense fallback={<VaultSkeleton />}>
          <VaultLoader params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
