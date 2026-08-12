import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { app } from "../mock-api/server.js";
import { verifyEmail } from "../src/tools/verifyEmail.js";
import { InboxValidClient } from "../src/services/inboxValidClient.js";

// ─── Test Server Setup ──────────────────────────────────────────────────────

let server: Server;
let client: InboxValidClient;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        client = new InboxValidClient({
          baseUrl: `http://localhost:${addr.port}`,
        });
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

// ─── Helpers ────────────────────────────────────────────────────────────────

async function triggerFailures(count: number): Promise<void> {
  const addr = server.address();
  if (!addr || typeof addr !== "object") return;
  await fetch(`http://localhost:${addr.port}/admin/fail`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ count }),
  });
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe("verifyEmail tool", () => {
  // ── Happy Paths ───────────────────────────────────────────────────────

  it("returns valid for user@gmail.com", async () => {
    const result = await verifyEmail({ address: "user@gmail.com" }, client);

    expect(result).toEqual({
      address: "user@gmail.com",
      status: "valid",
      reason: "Mailbox appears deliverable",
    });
  });

  it("returns valid for john@gmail.com", async () => {
    const result = await verifyEmail({ address: "john@gmail.com" }, client);

    expect(result).toEqual({
      address: "john@gmail.com",
      status: "valid",
      reason: "Mailbox appears deliverable",
    });
  });

  it("returns valid for alice@yahoo.com", async () => {
    const result = await verifyEmail({ address: "alice@yahoo.com" }, client);

    expect(result).toEqual({
      address: "alice@yahoo.com",
      status: "valid",
      reason: "Mailbox appears deliverable",
    });
  });

  // ── Invalid Emails ────────────────────────────────────────────────────

  it("returns invalid for an @invalid-domain.test address", async () => {
    const result = await verifyEmail(
      { address: "someone@invalid-domain.test" },
      client,
    );

    expect(result).toEqual({
      address: "someone@invalid-domain.test",
      status: "invalid",
      reason: "Domain does not exist",
    });
  });

  // ── Risky Emails ──────────────────────────────────────────────────────

  it("returns risky for a temp@ address", async () => {
    const result = await verifyEmail(
      { address: "temp@example.com" },
      client,
    );

    expect(result).toEqual({
      address: "temp@example.com",
      status: "risky",
      reason: "Temporary or disposable email provider detected",
    });
  });

  it("returns risky for a disposable@ address", async () => {
    const result = await verifyEmail(
      { address: "disposable@example.com" },
      client,
    );

    expect(result).toEqual({
      address: "disposable@example.com",
      status: "risky",
      reason: "Temporary or disposable email provider detected",
    });
  });

  // ── Input Validation ──────────────────────────────────────────────────

  it("returns error for a malformed email", async () => {
    const result = await verifyEmail({ address: "not-an-email" }, client);

    expect(result.status).toBe("error");
    expect(result.reason).toContain("Invalid input");
  });

  it("returns error for missing address field", async () => {
    const result = await verifyEmail({}, client);

    expect(result.status).toBe("error");
    expect(result.address).toBe("unknown");
  });

  it("returns error for empty address", async () => {
    const result = await verifyEmail({ address: "" }, client);

    expect(result.status).toBe("error");
  });

  // ── Retry / Error Scenarios ───────────────────────────────────────────

  it("succeeds after a transient failure (retry works)", async () => {
    await triggerFailures(1);

    const result = await verifyEmail({ address: "user@gmail.com" }, client);

    expect(result.status).toBe("valid");
  });

  it("returns error after max retries exhausted", async () => {
    await triggerFailures(5);

    const result = await verifyEmail({ address: "user@gmail.com" }, client);

    expect(result).toEqual({
      address: "user@gmail.com",
      status: "error",
      reason: "Email verification service temporarily unavailable",
    });
  });

  it("returns error when service is unreachable", async () => {
    const unreachableClient = new InboxValidClient({
      baseUrl: "http://localhost:19999",
      maxAttempts: 1,
      timeoutMs: 1_000,
    });

    const result = await verifyEmail(
      { address: "user@gmail.com" },
      unreachableClient,
    );

    expect(result.status).toBe("error");
    expect(result.address).toBe("user@gmail.com");
  });
});
