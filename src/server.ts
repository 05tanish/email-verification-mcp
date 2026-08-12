import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { verifyEmail } from "./tools/verifyEmail.js";
import { InboxValidClient } from "./services/inboxValidClient.js";

// ─── Configuration ──────────────────────────────────────────────────────────

const INBOXVALID_API_URL =
  process.env["INBOXVALID_API_URL"] ?? "http://localhost:3001";

// ─── MCP Server Setup ───────────────────────────────────────────────────────

const server = new McpServer({
  name: "email-verification",
  version: "1.0.0",
});

const client = new InboxValidClient({ baseUrl: INBOXVALID_API_URL });

// ─── Tool Registration ─────────────────────────────────────────────────────

server.tool(
  "verify_email",
  "Verify whether an email address is valid, invalid, or risky using the InboxValid verification service.",
  {
    address: z
      .string()
      .email("Input must be a valid email address")
      .describe("The email address to verify"),
  },
  async ({ address }) => {
    const result = await verifyEmail({ address }, client);

    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(result, null, 2),
        },
      ],
      isError: result.status === "error",
    };
  },
);

// ─── Start Server ───────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[MCP] Email Verification server running on stdio");
}

main().catch((error: unknown) => {
  console.error("[MCP] Fatal error:", error);
  process.exit(1);
});
