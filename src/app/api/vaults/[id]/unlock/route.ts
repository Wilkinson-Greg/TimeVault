import { getClientIp, jsonNoStore, safeParseJson } from "@/lib/http";
import {
  startVaultCountdown,
  unlockVaultSchema,
  VaultServiceError,
} from "@/lib/vault-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await safeParseJson(request);
    const parsed = unlockVaultSchema.safeParse(body);

    if (!parsed.success) {
      return jsonNoStore(
        { error: "Password is required." },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(request);
    const vault = await startVaultCountdown(id, parsed.data.password, clientIp);
    return jsonNoStore(vault);
  } catch (error) {
    if (error instanceof VaultServiceError) {
      const headers: HeadersInit = error.retryAfterSeconds
        ? { "Retry-After": String(error.retryAfterSeconds) }
        : {};
      return jsonNoStore(
        {
          error: error.message,
          ...(error.retryAfterSeconds
            ? { retryAfterSeconds: error.retryAfterSeconds }
            : {}),
          ...error.meta,
        },
        { status: error.status, headers }
      );
    }
    console.error("[TimeVault] Failed to start countdown.");
    return jsonNoStore(
      { error: "Unable to process unlock request." },
      { status: 500 }
    );
  }
}
