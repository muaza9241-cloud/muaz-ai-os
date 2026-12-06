"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Cpu,
  LayoutDashboard,
  LogOut,
  Plug,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { AiCommandBar } from "@/components/ai-command-bar";
import { AuthPanel } from "@/components/auth-panel";
import { McpConnectPanel } from "@/components/mcp-connect-panel";
import { TaskBoard } from "@/components/task-board";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { signOut, useSession } from "@/lib/auth-client";
import { apiClient } from "@/lib/ky-client";

interface HealthResponse {
  status: string;
  defaultProvider?: "groq" | "openrouter" | "gemini";
  groqModel?: string;
  providers: {
    groq: boolean;
    openrouter: boolean;
    gemini: boolean;
  };
}

export function OsWorkspace() {
  const { data: session, isPending, refetch } = useSession();
  const [activeTab, setActiveTab] = useState<"dashboard" | "mcp">("dashboard");

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: () => apiClient.get("health").json<HealthResponse>(),
  });

  if (isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07080d] text-sm text-zinc-400">
        Booting Muaz AI OS...
      </div>
    );
  }

  if (!session?.user) {
    return (
      <AuthPanel
        onSuccess={() => {
          void refetch();
        }}
      />
    );
  }

  const providers = healthQuery.data?.providers;

  return (
    <div className="min-h-screen bg-[#07080d] text-zinc-100">
      {/* Top OS Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#07080d]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/15 text-blue-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold tracking-tight text-white">
                  Muaz AI OS
                </span>
                <Badge variant="success" className="gap-1 text-[10px]">
                  <Activity className="h-3 w-3" />
                  Online
                </Badge>
              </div>
              <p className="text-xs text-zinc-400">
                Signed in as {session.user.name} ({session.user.email})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden items-center gap-1.5 lg:flex">
              <Badge variant={providers?.groq ? "default" : "secondary"}>
                Groq {providers?.groq ? "Ready" : "Key Missing"}
              </Badge>
              <Badge variant={providers?.openrouter ? "default" : "secondary"}>
                OpenRouter {providers?.openrouter ? "Ready" : "Key Missing"}
              </Badge>
              <Badge variant={providers?.gemini ? "default" : "secondary"}>
                Gemini {providers?.gemini ? "Ready" : "Key Missing"}
              </Badge>
            </div>

            <Separator orientation="vertical" className="hidden h-6 lg:block" />

            <Button
              size="sm"
              variant={activeTab === "dashboard" ? "default" : "outline"}
              onClick={() => setActiveTab("dashboard")}
            >
              <LayoutDashboard className="h-4 w-4" />
              OS Workspace
            </Button>

            <Button
              size="sm"
              variant={activeTab === "mcp" ? "default" : "outline"}
              onClick={() => setActiveTab("mcp")}
            >
              <Plug className="h-4 w-4" />
              Remote MCP (17)
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await signOut();
                await refetch();
              }}
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {activeTab === "dashboard" ? (
          <>
            <AiCommandBar
              defaultProvider={healthQuery.data?.defaultProvider}
              groqModel={healthQuery.data?.groqModel}
              providers={providers}
            />
            <TaskBoard />
          </>
        ) : (
          <McpConnectPanel />
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-900 pt-4 text-xs text-zinc-500">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Protected by Better Auth + Drizzle PostgreSQL + Hono Zod Validation
          </span>
          <span className="font-mono">MCP Endpoint: /api/mcp (17 tools)</span>
        </footer>
      </main>
    </div>
  );
}
