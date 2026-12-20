import { jsonNoStore } from "@/lib/http";
import { abortVaultCountdown, VaultServiceError } from "@/lib/vault-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const vault = await abortVaultCountdown(id);
    return jsonNoStore(vault);
  } catch (error) {
    if (error instanceof VaultServiceError) {
      return jsonNoStore(
        { error: error.message, ...error.meta },
        { status: error.status }
      );
    }
    console.error("[TimeVault] Failed to abort countdown.");
    return jsonNoStore(
      { error: "Unable to abort countdown." },
      { status: 500 }
    );
  }
}
