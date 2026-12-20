import { jsonNoStore, safeParseJson } from "@/lib/http";
import { createVault, VaultServiceError } from "@/lib/vault-service";

export async function POST(request: Request) {
  try {
    const body = await safeParseJson(request);
    if (!body || typeof body !== "object") {
      return jsonNoStore(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const vault = await createVault(body as Parameters<typeof createVault>[0]);
    return jsonNoStore(vault, { status: 201 });
  } catch (error) {
    if (error instanceof VaultServiceError) {
      return jsonNoStore(
        { error: error.message, ...error.meta },
        { status: error.status }
      );
    }
    const reason =
      error instanceof Error ? `${error.name}: ${error.message}` : "Unknown error";
    console.error(`[TimeVault] Failed to create vault (${reason}).`);
    return jsonNoStore(
      { error: "Unable to create vault right now." },
      { status: 500 }
    );
  }
}
