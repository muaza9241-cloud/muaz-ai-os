"use client";

import { Check, Copy, Plug, Server, Terminal } from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const MCP_TOOLS: Array<{ name: string; category: string; desc: string }> = [
  { name: "create_task", category: "Tasks", desc: "Create task with priority & schedule" },
  { name: "list_tasks", category: "Tasks", desc: "Filter tasks by status, priority, view" },
  { name: "get_task", category: "Tasks", desc: "Fetch single task by ID" },
  { name: "update_task", category: "Tasks", desc: "Modify task fields" },
  { name: "delete_task", category: "Tasks", desc: "Delete task permanently" },
  { name: "complete_task", category: "Tasks", desc: "Mark task completed" },
  { name: "bulk_create_tasks", category: "Tasks", desc: "Create up to 50 tasks at once" },
  { name: "prioritize_tasks", category: "Tasks", desc: "Persist priority or schedule order" },
  { name: "get_overdue_tasks", category: "Schedule", desc: "List open overdue tasks" },
  { name: "get_today_schedule", category: "Schedule", desc: "Today's chronological schedule" },
  { name: "reschedule_task", category: "Schedule", desc: "Move dueDate / scheduledStart" },
  { name: "create_note", category: "Notes", desc: "Save tagged productivity note" },
  { name: "list_notes", category: "Notes", desc: "List all user notes" },
  { name: "search_notes", category: "Notes", desc: "Keyword search across notes" },
  { name: "delete_note", category: "Notes", desc: "Delete note by ID" },
  { name: "daily_summary", category: "Insights", desc: "Completion rate, top priorities & notes" },
  { name: "clear_completed_tasks", category: "Tasks", desc: "Purge completed tasks" },
];

export function McpConnectPanel() {
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const mcpUrl = `${origin}/api/mcp`;

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        "muaz-ai-os": {
          type: "streamable-http",
          url: mcpUrl,
          headers: {
            Authorization: "Bearer YOUR_MCP_AUTH_TOKEN_IF_SET",
          },
        },
      },
    },
    null,
    2
  );

  function copyText(key: string, value: string) {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <Server className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base">
                  Remote MCP Server (Streamable HTTP / SSE)
                </CardTitle>
                <CardDescription>
                  Connect Claude or ChatGPT directly to your PostgreSQL task & note engine
                </CardDescription>
              </div>
            </div>
            <Badge variant="success">17 Tools Ready</Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-zinc-400">
              Remote MCP Endpoint URL
            </span>
            <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2">
              <Plug className="h-4 w-4 shrink-0 text-emerald-400" />
              <code className="flex-1 truncate font-mono text-xs text-emerald-300">
                {mcpUrl}
              </code>
              <Button
                size="sm"
                variant="outline"
                onClick={() => copyText("url", mcpUrl)}
              >
                {copiedKey === "url" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === "url" ? "Copied" : "Copy URL"}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-white">
                  Claude (Web / Desktop Connectors)
                </span>
                <Badge variant="outline">Streamable HTTP</Badge>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-xs text-zinc-400">
                <li>
                  Open Claude Settings → <strong className="text-zinc-200">Connectors</strong> → Add Custom Connector.
                </li>
                <li>
                  Paste <code className="text-blue-300">{mcpUrl}</code> as the Remote MCP Server URL.
                </li>
                <li>
                  For local testing, expose via <code className="text-zinc-200">ngrok http 3000</code> or deploy to Vercel.
                </li>
              </ol>
            </div>

            <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-white">
                  ChatGPT (Developer Mode / MCP)
                </span>
                <Badge variant="outline">17 Tools</Badge>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-xs text-zinc-400">
                <li>
                  Enable <strong className="text-zinc-200">Developer Mode</strong> in ChatGPT Connectors.
                </li>
                <li>
                  Add an MCP connector pointing to <code className="text-blue-300">{mcpUrl}</code>.
                </li>
                <li>
                  If <code className="text-zinc-200">MCP_AUTH_TOKEN</code> is set, pass it as a Bearer token.
                </li>
              </ol>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                <Terminal className="h-3.5 w-3.5" />
                MCP Client JSON Configuration
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => copyText("json", claudeConfig)}
              >
                {copiedKey === "json" ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === "json" ? "Copied JSON" : "Copy JSON"}
              </Button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs text-zinc-300">
              {claudeConfig}
            </pre>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm">Exposed MCP Tool Registry (17)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {MCP_TOOLS.map((item) => (
              <div
                key={item.name}
                className="flex flex-col justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-xs font-semibold text-blue-300">
                    {item.name}
                  </code>
                  <Badge variant="secondary" className="text-[10px]">
                    {item.category}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-zinc-400">{item.desc}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
