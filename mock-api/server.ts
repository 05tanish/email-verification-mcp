import express, { type Request, type Response } from "express";

// ─── Configuration ──────────────────────────────────────────────────────────

const PORT = parseInt(process.env["MOCK_API_PORT"] ?? "3001", 10);

/**
 * Global flag: when true, the next N requests will return HTTP 500
 * to simulate transient failures. Controlled via POST /admin/fail.
 */
let failuresRemaining = 0;

// ─── Deterministic Rules ────────────────────────────────────────────────────

interface VerificationRule {
  match: (email: string) => boolean;
  status: "valid" | "invalid" | "risky";
  reason: string;
}

const RULES: VerificationRule[] = [
  // Invalid: domain-based
  {
    match: (email) => email.endsWith("@invalid-domain.test"),
    status: "invalid",
    reason: "Domain does not exist",
  },
  // Risky: disposable/temporary prefixes
  {
    match: (email) => email.startsWith("temp@"),
    status: "risky",
    reason: "Temporary or disposable email provider detected",
  },
  {
    match: (email) => email.startsWith("disposable@"),
    status: "risky",
    reason: "Temporary or disposable email provider detected",
  },
  // Valid: well-known addresses
  {
    match: (email) =>
      ["user@gmail.com", "john@gmail.com", "alice@yahoo.com"].includes(email),
    status: "valid",
    reason: "Mailbox appears deliverable",
  },
];

/**
 * Determine the verification result for an email.
 * Falls back to a deterministic hash-based result for unknown addresses.
 */
function classify(email: string): { status: string; reason: string } {
  for (const rule of RULES) {
    if (rule.match(email)) {
      return { status: rule.status, reason: rule.reason };
    }
  }

  // Default: treat any well-formed email as valid
  return { status: "valid", reason: "Mailbox appears deliverable" };
}

// ─── Express App ────────────────────────────────────────────────────────────

const app = express();
app.use(express.json());

/**
 * POST /verify
 * Accepts { email: string } and returns { status, reason }.
 */
app.post("/verify", (req: Request, res: Response): void => {
  // Simulate transient failure
  if (failuresRemaining > 0) {
    failuresRemaining--;
    res.status(500).json({ error: "Internal server error (simulated)" });
    return;
  }

  const { email } = req.body as { email?: string };

  if (!email || typeof email !== "string") {
    res.status(400).json({ error: "Missing or invalid 'email' field" });
    return;
  }

  const result = classify(email);
  res.json(result);
});

/**
 * POST /admin/fail
 * Set the number of subsequent requests that should return HTTP 500.
 * Body: { count: number }
 */
app.post("/admin/fail", (req: Request, res: Response): void => {
  const { count } = req.body as { count?: number };
  failuresRemaining = typeof count === "number" && count > 0 ? count : 1;
  res.json({ failuresRemaining });
});

/**
 * GET /health
 * Simple health-check endpoint.
 */
app.get("/health", (_req: Request, res: Response): void => {
  res.json({ status: "ok" });
});

// ─── Start ──────────────────────────────────────────────────────────────────

if (process.env["NODE_ENV"] !== "test") {
  app.listen(PORT, () => {
    console.log(`[MockAPI] InboxValid mock running on http://localhost:${PORT}`);
  });
}

export { app };
