import {
  InboxValidResponseSchema,
  type InboxValidResponse,
  type VerificationResult,
} from "../schemas/email.js";

// ─── Configuration ──────────────────────────────────────────────────────────

export interface InboxValidClientConfig {
  /** Base URL of the InboxValid API (e.g. http://localhost:3001). */
  baseUrl: string;
  /** Maximum number of attempts (including the initial request). */
  maxAttempts?: number;
  /** Request timeout in milliseconds. */
  timeoutMs?: number;
}

const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_TIMEOUT_MS = 5_000;

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Delay execution for `ms` milliseconds. */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Calculate the backoff delay for a given attempt index (0-based).
 *
 * Attempt 0 → 0 ms (immediate)
 * Attempt 1 → 500 ms
 * Attempt 2 → 1000 ms
 */
function backoffDelay(attempt: number): number {
  if (attempt <= 0) return 0;
  return attempt * 500;
}

/** Returns `true` for errors that are worth retrying. */
function isTransientError(status: number): boolean {
  return status >= 500;
}

// ─── Client ─────────────────────────────────────────────────────────────────

/**
 * HTTP client for the InboxValid email verification API.
 *
 * Encapsulates request construction, response validation,
 * timeout handling, and retry logic with exponential backoff.
 */
export class InboxValidClient {
  private readonly baseUrl: string;
  private readonly maxAttempts: number;
  private readonly timeoutMs: number;

  constructor(config: InboxValidClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, ""); // strip trailing slash
    this.maxAttempts = config.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /**
   * Verify an email address via the InboxValid API.
   *
   * Retries transient failures (network errors, timeouts, 5xx)
   * with exponential backoff. Returns a structured result in all cases.
   */
  async verify(email: string): Promise<VerificationResult> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
      // Wait for backoff delay (0 ms on first attempt)
      if (attempt > 0) {
        await delay(backoffDelay(attempt));
      }

      try {
        const result = await this.sendRequest(email);
        return {
          address: email,
          status: result.status,
          reason: result.reason,
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));

        // Don't retry client-level validation errors (4xx)
        if (isNonRetryableError(lastError)) {
          return {
            address: email,
            status: "error",
            reason: lastError.message,
          };
        }

        // Log retry attempt (server-side observability)
        console.error(
          `[InboxValidClient] Attempt ${attempt + 1}/${this.maxAttempts} failed: ${lastError.message}`,
        );
      }
    }

    // All retries exhausted
    return {
      address: email,
      status: "error",
      reason: "Email verification service temporarily unavailable",
    };
  }

  // ── Private ─────────────────────────────────────────────────────────────

  /** Send a single HTTP request to the InboxValid API. */
  private async sendRequest(email: string): Promise<InboxValidResponse> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
        signal: controller.signal,
      });
    } catch (error) {
      // Network error or timeout (AbortError)
      if (error instanceof DOMException && error.name === "AbortError") {
        throw new TransientError("Request timed out");
      }
      throw new TransientError(
        `Network error: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      clearTimeout(timeoutId);
    }

    // Non-retryable client errors
    if (response.status >= 400 && response.status < 500) {
      const body = await response.text();
      throw new NonRetryableError(
        `Validation error (${response.status}): ${body}`,
      );
    }

    // Retryable server errors
    if (isTransientError(response.status)) {
      throw new TransientError(
        `Server error: HTTP ${response.status}`,
      );
    }

    // Parse and validate the response body
    const json: unknown = await response.json();
    const parsed = InboxValidResponseSchema.safeParse(json);

    if (!parsed.success) {
      throw new NonRetryableError(
        `Unexpected API response format: ${parsed.error.message}`,
      );
    }

    return parsed.data;
  }
}

// ─── Error Classes ──────────────────────────────────────────────────────────

/** Represents a transient error that should be retried. */
export class TransientError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientError";
  }
}

/** Represents an error that should NOT be retried. */
export class NonRetryableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NonRetryableError";
  }
}

function isNonRetryableError(error: Error): boolean {
  return error instanceof NonRetryableError;
}
