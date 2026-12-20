import { jsonNoStore } from "@/lib/http";
import { revealVaultSecret, VaultServiceError } from "@/lib/vault-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const result = await revealVaultSecret(id);
    return jsonNoStore(result);
  } catch (error) {
    if (error instanceof VaultServiceError) {
      return jsonNoStore(
        { error: error.message, ...error.meta },
        { status: error.status }
      );
    }
    console.error("[TimeVault] Failed to reveal vault.");
    return jsonNoStore(
      { error: "Unable to reveal vault secret." },
      { status: 500 }
    );
  }
}
