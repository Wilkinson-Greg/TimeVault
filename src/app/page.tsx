import { Suspense } from "react";
import { connection } from "next/server";
import { Clock, KeyRound, ShieldCheck } from "lucide-react";
import { BrandHeader } from "@/components/BrandHeader";
import { CreateVaultForm } from "@/components/CreateVaultForm";
import { getLockDurationSeconds } from "@/lib/config";

async function CreateVaultSection() {
  await connection();
  const lockDurationSeconds = getLockDurationSeconds();
  return <CreateVaultForm lockDurationSeconds={lockDurationSeconds} />;
}

function FormSkeleton() {
  return (
    <div className="rounded-2xl border border-zinc-800/80 bg-[#11151d]/90 p-5 sm:p-8 animate-pulse space-y-5">
      <div className="h-10 rounded-xl bg-zinc-800/60" />
      <div className="h-12 rounded-xl bg-zinc-800/50" />
      <div className="h-28 rounded-xl bg-zinc-800/50" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="h-12 rounded-xl bg-zinc-800/50" />
        <div className="h-12 rounded-xl bg-zinc-800/50" />
      </div>
      <div className="h-12 rounded-xl bg-zinc-700/50" />
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="relative min-h-full flex flex-col">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.08),transparent_65%)]"
        aria-hidden="true"
      />

      <BrandHeader />

      <main className="relative flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-6 pb-16">
        <div className="mb-8 text-center sm:text-left">
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-zinc-50">
            Put time between impulse and access.
          </h1>
          <p className="mt-3 text-sm sm:text-base leading-relaxed text-zinc-400 max-w-xl">
            Seal sensitive text behind a password and a mandatory
            server-enforced cooling-off countdown. Neither a page refresh nor a
            local clock change can unlock it early.
          </p>
        </div>

        <Suspense fallback={<FormSkeleton />}>
          <CreateVaultSection />
        </Suspense>

        <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-zinc-400">
          <div className="rounded-xl border border-zinc-800/70 bg-zinc-900/35 p-3.5 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-zinc-300 mt-0.5" />
            <span>
              <strong className="text-zinc-200 font-medium">AES-256-GCM</strong>{" "}
              encryption at rest with random IVs &amp; AAD binding.
            </span>
          </div>
          <div className="rounded-xl border border-zinc-800/70 bg-zinc-900/35 p-3.5 flex items-start gap-2.5">
            <KeyRound className="h-4 w-4 shrink-0 text-zinc-300 mt-0.5" />
            <span>
              <strong className="text-zinc-200 font-medium">scrypt</strong>{" "}
              password hashing with constant-time checks.
            </span>
          </div>
          <div className="rounded-xl border border-zinc-800/70 bg-zinc-900/35 p-3.5 flex items-start gap-2.5">
            <Clock className="h-4 w-4 shrink-0 text-zinc-300 mt-0.5" />
            <span>
              <strong className="text-zinc-200 font-medium">
                Server-synced
              </strong>{" "}
              countdown with instant abort &amp; reset.
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
