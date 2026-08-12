import { z } from "zod";

// ─── Input Schema ────────────────────────────────────────────────────────────

/** Zod schema for the verify_email tool input. */
export const VerifyEmailInputSchema = z.object({
  address: z
    .string()
    .email("Input must be a valid email address")
    .describe("The email address to verify"),
});

export type VerifyEmailInput = z.infer<typeof VerifyEmailInputSchema>;

// ─── Verification Statuses ──────────────────────────────────────────────────

export const VERIFICATION_STATUSES = [
  "valid",
  "invalid",
  "risky",
  "error",
] as const;

export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

// ─── Output Types ───────────────────────────────────────────────────────────

/** Structured result returned by the verify_email tool. */
export interface VerificationResult {
  address: string;
  status: VerificationStatus;
  reason: string;
}

// ─── Mock API Schemas ───────────────────────────────────────────────────────

/** Zod schema to validate the response from the InboxValid API. */
export const InboxValidResponseSchema = z.object({
  status: z.enum(["valid", "invalid", "risky"]),
  reason: z.string().min(1),
});

export type InboxValidResponse = z.infer<typeof InboxValidResponseSchema>;

/** Shape of the request body sent to the InboxValid API. */
export interface InboxValidRequest {
  email: string;
}
