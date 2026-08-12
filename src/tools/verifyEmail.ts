import { VerifyEmailInputSchema, type VerificationResult } from "../schemas/email.js";
import { InboxValidClient } from "../services/inboxValidClient.js";

/**
 * Verify an email address using the InboxValid service.
 *
 * 1. Validates the input with Zod.
 * 2. Delegates to InboxValidClient for the HTTP call.
 * 3. Returns a structured VerificationResult in every case.
 */
export async function verifyEmail(
  input: unknown,
  client: InboxValidClient,
): Promise<VerificationResult> {
  // ── Input Validation ────────────────────────────────────────────────────
  const parsed = VerifyEmailInputSchema.safeParse(input);

  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      address: typeof (input as Record<string, unknown>)?.address === "string"
        ? (input as Record<string, unknown>).address as string
        : "unknown",
      status: "error",
      reason: `Invalid input: ${firstIssue?.message ?? "Validation failed"}`,
    };
  }

  const { address } = parsed.data;

  // ── Verification ────────────────────────────────────────────────────────
  return client.verify(address);
}
