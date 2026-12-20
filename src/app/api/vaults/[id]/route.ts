import { jsonNoStore } from "@/lib/http";
import {
  deleteVault,
  getPublicVaultState,
  VaultServiceError,
} from "@/lib/vault-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const vault = await getPublicVaultState(id);
    if (!vault) {
      return jsonNoStore({ error: "Vault not found." }, { status: 404 });
    }
    return jsonNoStore(vault);
  } catch (error) {
    if (error instanceof VaultServiceError) {
      return jsonNoStore(
        { error: error.message, ...error.meta },
        { status: error.status }
      );
    }
    console.error("[TimeVault] Failed to fetch vault.");
    return jsonNoStore(
      { error: "Unable to retrieve vault status." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const result = await deleteVault(id);
    return jsonNoStore(result);
  } catch (error) {
    if (error instanceof VaultServiceError) {
      return jsonNoStore(
        { error: error.message, ...error.meta },
        { status: error.status }
      );
    }
    console.error("[TimeVault] Failed to delete vault.");
    return jsonNoStore(
      { error: "Unable to delete vault." },
      { status: 500 }
    );
  }
}
