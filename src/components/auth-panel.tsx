"use client";

import { useState } from "react";
import { Cpu, Lock, Mail, Sparkles, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { signIn, signUp } from "@/lib/auth-client";
import { signInFormSchema, signUpFormSchema } from "@/lib/validators";

interface AuthPanelProps {
  onSuccess: () => void;
}

export function AuthPanel({ onSuccess }: AuthPanelProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "signin") {
      const parsed = signInFormSchema.safeParse({ email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Invalid sign-in details");
        return;
      }

      setLoading(true);
      try {
        const res = await signIn.email({
          email: parsed.data.email,
          password: parsed.data.password,
        });
        if (res.error) {
          setError(res.error.message ?? "Sign in failed");
          return;
        }
        onSuccess();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Sign in failed");
      } finally {
        setLoading(false);
      }
    } else {
      const parsed = signUpFormSchema.safeParse({ name, email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Invalid sign-up details");
        return;
      }

      setLoading(true);
      try {
        const res = await signUp.email({
          name: parsed.data.name,
          email: parsed.data.email,
          password: parsed.data.password,
        });
        if (res.error) {
          setError(res.error.message ?? "Sign up failed");
          return;
        }
        onSuccess();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Sign up failed");
      } finally {
        setLoading(false);
      }
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#07080d] px-4 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(37,99,235,0.16),transparent_55%),radial-gradient(circle_at_bottom_right,rgba(16,185,129,0.1),transparent_45%)]" />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-500/30 bg-blue-500/10 text-blue-400 shadow-lg shadow-blue-950/40">
            <Cpu className="h-6 w-6" />
          </div>
          <div className="flex items-center justify-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Muaz AI OS
            </h1>
            <Badge variant="default">v1.0</Badge>
          </div>
          <p className="text-sm text-zinc-400">
            Voice-driven Task OS, OpenRouter/Gemini AI Agent & 17-tool Remote MCP Server
          </p>
        </div>

        <Card className="border-zinc-800/90 bg-zinc-950/90 shadow-2xl">
          <CardHeader className="pb-4">
            <Tabs
              value={mode}
              onValueChange={(v) => {
                setMode(v as "signin" | "signup");
                setError(null);
              }}
            >
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="signin">Sign In</TabsTrigger>
                <TabsTrigger value="signup">Create Account</TabsTrigger>
              </TabsList>
            </Tabs>
            <CardTitle className="pt-3 text-lg">
              {mode === "signin" ? "Welcome back" : "Initialize your OS workspace"}
            </CardTitle>
            <CardDescription>
              {mode === "signin"
                ? "Sign in with your email and password to manage tasks & MCP."
                : "Create an account backed by PostgreSQL & Better Auth."}
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="auth-name">Full Name</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                    <Input
                      id="auth-name"
                      type="text"
                      placeholder="Muaz"
                      className="pl-9"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="auth-email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <Input
                    id="auth-email"
                    type="email"
                    placeholder="you@example.com"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="auth-password">Password</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                  <Input
                    id="auth-password"
                    type="password"
                    placeholder="Minimum 8 characters"
                    className="pl-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                  {error}
                </div>
              )}

              <Button type="submit" className="w-full" disabled={loading}>
                <Sparkles className="h-4 w-4" />
                {loading
                  ? "Authenticating..."
                  : mode === "signin"
                    ? "Enter OS Workspace"
                    : "Create Workspace Account"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
