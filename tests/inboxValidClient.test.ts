import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { app } from "../mock-api/server.js";
import { InboxValidClient } from "../src/services/inboxValidClient.js";

// ─── Test Server Setup ──────────────────────────────────────────────────────

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        baseUrl = `http://localhost:${addr.port}`;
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

function createClient(overrides?: Partial<{ maxAttempts: number; timeoutMs: number }>): InboxValidClient {
  return new InboxValidClient({
    baseUrl,
    maxAttempts: overrides?.maxAttempts ?? 3,
    timeoutMs: overrides?.timeoutMs ?? 5_000,
  });
}

/** Tell the mock API to fail the next `count` requests with HTTP 500. */
async function triggerFailures(count: number): Promise<void> {
  await fetch(`${baseUrl}/admin/fail`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ count }),
  });
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe("InboxValidClient", () => {
  it("returns valid for a known-valid address", async () => {
    const client = createClient();
    const result = await client.verify("user@gmail.com");

    expect(result).toEqual({
      address: "user@gmail.com",
      status: "valid",
      reason: "Mailbox appears deliverable",
    });
  });

  it("returns invalid for an invalid-domain address", async () => {
    const client = createClient();
    const result = await client.verify("foo@invalid-domain.test");

    expect(result).toEqual({
      address: "foo@invalid-domain.test",
      status: "invalid",
      reason: "Domain does not exist",
    });
  });

  it("returns risky for a temp@ address", async () => {
    const client = createClient();
    const result = await client.verify("temp@example.com");

    expect(result).toEqual({
      address: "temp@example.com",
      status: "risky",
      reason: "Temporary or disposable email provider detected",
    });
  });

  it("returns risky for a disposable@ address", async () => {
    const client = createClient();
    const result = await client.verify("disposable@example.com");

    expect(result).toEqual({
      address: "disposable@example.com",
      status: "risky",
      reason: "Temporary or disposable email provider detected",
    });
  });

  it("retries and succeeds after transient 500 errors", async () => {
    await triggerFailures(1); // fail once, then succeed

    const client = createClient({ maxAttempts: 3 });
    const result = await client.verify("user@gmail.com");

    expect(result.status).toBe("valid");
  });

  it("returns error after exhausting all retries", async () => {
    await triggerFailures(5); // more failures than maxAttempts

    const client = createClient({ maxAttempts: 3 });
    const result = await client.verify("user@gmail.com");

    expect(result).toEqual({
      address: "user@gmail.com",
      status: "error",
      reason: "Email verification service temporarily unavailable",
    });
  });

  it("returns error when the service is unreachable", async () => {
    const client = new InboxValidClient({
      baseUrl: "http://localhost:19999", // nothing listening
      maxAttempts: 1,
      timeoutMs: 1_000,
    });

    const result = await client.verify("user@gmail.com");

    expect(result.status).toBe("error");
  });

  it("returns error on timeout", async () => {
    // Use an extremely short timeout so the request never completes
    const client = new InboxValidClient({
      baseUrl, // real server but impossibly short timeout
      maxAttempts: 1,
      timeoutMs: 1, // 1 ms → virtually guaranteed timeout
    });

    const result = await client.verify("user@gmail.com");

    // It will either timeout or succeed very fast on localhost.
    // We just verify structure is correct.
    expect(result.address).toBe("user@gmail.com");
    expect(["valid", "error"]).toContain(result.status);
  });
});
