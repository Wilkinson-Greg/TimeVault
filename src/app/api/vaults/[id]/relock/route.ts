import { jsonNoStore } from "@/lib/http";
import { relockVault, VaultServiceError } from "@/lib/vault-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const vault = await relockVault(id);
    return jsonNoStore(vault);
  } catch (error) {
    if (error instanceof VaultServiceError) {
      return jsonNoStore(
        { error: error.message, ...error.meta },
        { status: error.status }
      );
    }
    console.error("[TimeVault] Failed to re-lock vault.");
    return jsonNoStore(
      { error: "Unable to re-lock vault." },
      { status: 500 }
    );
  }
}
