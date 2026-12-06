import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { asc } from "drizzle-orm";
import { db, user } from "@/db";
import { auth } from "@/lib/auth";
import { createProductivityMcpServer, MCP_TOOL_NAMES } from "@/lib/mcp-server";

export const dynamic = "force-dynamic";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Accept, Authorization, mcp-session-id, mcp-protocol-version, x-user-id, x-mcp-token",
  "Access-Control-Expose-Headers": "mcp-session-id",
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function resolveMcpUserId(req: Request): Promise<
  | { ok: true; userId: string }
  | { ok: false; status: number; message: string }
> {
  const configuredToken = process.env.MCP_AUTH_TOKEN?.trim();
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice(7).trim()
    : null;
  const url = new URL(req.url);
  const queryToken = url.searchParams.get("token");
  const headerToken = req.headers.get("x-mcp-token");
  const providedToken = bearerToken || headerToken || queryToken;

  const session = await auth.api.getSession({ headers: req.headers });
  if (session?.user?.id) {
    return { ok: true, userId: session.user.id };
  }

  if (configuredToken && providedToken !== configuredToken) {
    return {
      ok: false,
      status: 401,
      message: "Unauthorized MCP request. Provide valid Bearer MCP_AUTH_TOKEN or sign in.",
    };
  }

  const explicitUserId =
    req.headers.get("x-user-id") || url.searchParams.get("userId");
  if (explicitUserId) {
    return { ok: true, userId: explicitUserId };
  }

  const [firstUser] = await db
    .select({ id: user.id })
    .from(user)
    .orderBy(asc(user.createdAt))
    .limit(1);

  if (!firstUser) {
    return {
      ok: false,
      status: 404,
      message: "No workspace user exists yet. Sign up in Muaz AI OS first.",
    };
  }

  return { ok: true, userId: firstUser.id };
}

async function handleMcpRequest(req: Request): Promise<Response> {
  // Provide human-friendly metadata when opened directly in a browser without SSE Accept header
  if (
    req.method === "GET" &&
    !req.headers.get("accept")?.includes("text/event-stream")
  ) {
    return withCors(
      Response.json({
        name: "muaz-ai-os",
        version: "1.0.0",
        transport: "streamable-http",
        endpoint: "/api/mcp",
        toolCount: MCP_TOOL_NAMES.length,
        tools: MCP_TOOL_NAMES,
      })
    );
  }

  const resolved = await resolveMcpUserId(req);
  if (!resolved.ok) {
    return withCors(
      Response.json({ error: resolved.message }, { status: resolved.status })
    );
  }

  const server = createProductivityMcpServer(resolved.userId);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  await server.connect(transport);
  const response = await transport.handleRequest(req);
  return withCors(response);
}

export async function GET(req: Request) {
  return handleMcpRequest(req);
}

export async function POST(req: Request) {
  return handleMcpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpRequest(req);
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}
