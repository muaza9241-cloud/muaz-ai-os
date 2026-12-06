"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Loader2,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Wand2,
  Wrench,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiClient } from "@/lib/ky-client";
import { aiChatRequestSchema, type AiProviderMode } from "@/lib/validators";

interface ToolActionLog {
  toolName: string;
  input: unknown;
  output: unknown;
}

interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string;
  model?: string;
  toolActions?: ToolActionLog[];
}

interface AiChatResponse {
  reply: string;
  provider: AiProviderMode;
  model: string;
  toolActions: ToolActionLog[];
}

interface AiCommandBarProps {
  defaultProvider?: AiProviderMode;
  groqModel?: string;
  providers?: {
    groq: boolean;
    openrouter: boolean;
    gemini: boolean;
  };
}

const QUICK_COMMANDS = [
  "Listen and follow orders, arrange my tasks by priority",
  "Create an urgent task to review Q4 roadmap today at 4pm",
  "List all pending high priority tasks",
  "Mark completed tasks clean and summarize what's left",
];

export function AiCommandBar({
  defaultProvider,
  groqModel,
  providers,
}: AiCommandBarProps) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<AiProviderMode>(defaultProvider ?? "openrouter");
  const hasSelectedModeRef = useRef(false);

  useEffect(() => {
    if (!hasSelectedModeRef.current && defaultProvider) {
      setMode(defaultProvider);
    }
  }, [defaultProvider]);
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "AI Command Engine ready. Speak or type orders like \"arrange my tasks by priority\" or \"create an urgent task for tomorrow\" to execute live database tool calls.",
    },
  ]);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  const chatMutation = useMutation({
    mutationFn: async (payload: {
      message: string;
      mode: AiProviderMode;
      history: Array<{ role: "user" | "assistant"; content: string }>;
    }) => {
      return apiClient
        .post("ai/chat", { json: payload })
        .json<AiChatResponse>();
    },
    onSuccess: (data) => {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: data.reply,
          provider: data.provider,
          model: data.model,
          toolActions: data.toolActions,
        },
      ]);
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      void queryClient.invalidateQueries({ queryKey: ["schedules"] });
    },
    onError: async (err: unknown) => {
      let detail = "AI request failed. Check your API keys in .env.";
      if (err && typeof err === "object" && "response" in err) {
        try {
          const body = (await (err as { response: Response }).response.json()) as {
            error?: string;
          };
          if (body?.error) detail = body.error;
        } catch {
          // ignore JSON parse failure
        }
      }
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: `Error: ${detail}`,
        },
      ]);
    },
  });

  const transcribeMutation = useMutation({
    mutationFn: async (audioBlob: Blob) => {
      const formData = new FormData();
      formData.append("audio", audioBlob, "voice-command.webm");
      return apiClient
        .post("voice/transcribe", { body: formData })
        .json<{ text: string; provider: string }>();
    },
    onSuccess: (data) => {
      if (data.text) {
        sendCommand(data.text);
      } else {
        setVoiceError("No speech detected in audio recording.");
      }
    },
    onError: async (err: unknown) => {
      let detail = "Voice transcription failed. Check GROQ_API_KEY or GEMINI_API_KEY.";
      if (err && typeof err === "object" && "response" in err) {
        try {
          const body = (await (err as { response: Response }).response.json()) as {
            error?: string;
          };
          if (body?.error) detail = body.error;
        } catch {
          // ignore
        }
      }
      setVoiceError(detail);
    },
  });

  function sendCommand(rawMessage: string) {
    const parsed = aiChatRequestSchema.safeParse({
      message: rawMessage,
      mode,
    });
    if (!parsed.success) {
      setVoiceError(parsed.error.issues[0]?.message ?? "Enter a command first.");
      return;
    }

    setVoiceError(null);
    const history = messages
      .filter((m) => m.id !== "welcome")
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        role: "user",
        content: parsed.data.message,
      },
    ]);
    setInput("");

    chatMutation.mutate({
      message: parsed.data.message,
      mode: parsed.data.mode ?? mode,
      history,
    });
  }

  async function toggleRecording() {
    setVoiceError(null);

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) {
          transcribeMutation.mutate(blob);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch (err) {
      setVoiceError(
        err instanceof Error ? err.message : "Microphone permission denied."
      );
    }
  }

  const isBusy = chatMutation.isPending || transcribeMutation.isPending;

  return (
    <Card className="border-blue-500/20 bg-gradient-to-b from-zinc-900/90 to-zinc-950/95">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <CardTitle className="text-sm font-semibold">
              AI Command & Voice Orchestrator
            </CardTitle>
            <p className="text-xs text-zinc-400">
              Natural language tool calls + Groq Whisper / Gemini Voice
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={mode}
            onValueChange={(val) => {
              hasSelectedModeRef.current = true;
              setMode(val as AiProviderMode);
            }}
          >
            <SelectTrigger className="h-8 w-[215px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="groq">
                {groqModel && groqModel !== "auto"
                  ? `Groq (${groqModel})`
                  : "Groq Auto (Tool Models)"}
                {providers?.groq ? " · Default" : ""}
              </SelectItem>
              <SelectItem value="openrouter">OpenRouter Gateway</SelectItem>
              <SelectItem value="gemini">Google Gemini Live</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <ScrollArea className="h-56 rounded-lg border border-zinc-800/80 bg-zinc-950/80 p-3">
          <div className="space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1.5 ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-blue-600 text-white"
                      : "border border-zinc-800 bg-zinc-900/90 text-zinc-200"
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.model && (
                    <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-zinc-400">
                      <Sparkles className="h-3 w-3 text-blue-400" />
                      <span>
                        {msg.provider} · {msg.model}
                      </span>
                    </div>
                  )}
                </div>

                {msg.toolActions && msg.toolActions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {msg.toolActions.map((action, idx) => (
                      <Badge
                        key={`${msg.id}-tool-${idx}`}
                        variant="success"
                        className="gap-1 font-mono text-[10px]"
                      >
                        <Wrench className="h-3 w-3" />
                        {action.toolName}()
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {isBusy && (
              <div className="flex items-center gap-2 text-xs text-blue-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  {transcribeMutation.isPending
                    ? "Transcribing voice with Groq Whisper..."
                    : "Executing AI tool calls..."}
                </span>
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="flex flex-wrap gap-1.5">
          {QUICK_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={isBusy}
              onClick={() => sendCommand(cmd)}
              className="inline-flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-[11px] text-zinc-300 transition hover:border-blue-500/40 hover:bg-zinc-800 hover:text-white disabled:opacity-50 cursor-pointer"
            >
              <Wand2 className="h-3 w-3 text-blue-400" />
              {cmd}
            </button>
          ))}
        </div>

        {voiceError && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
            {voiceError}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendCommand(input);
          }}
          className="flex items-center gap-2"
        >
          <Button
            type="button"
            variant={isRecording ? "destructive" : "outline"}
            size="icon"
            onClick={toggleRecording}
            disabled={chatMutation.isPending || transcribeMutation.isPending}
            title={isRecording ? "Stop recording & execute" : "Speak voice command"}
          >
            {isRecording ? (
              <MicOff className="h-4 w-4 animate-pulse" />
            ) : (
              <Mic className="h-4 w-4 text-blue-400" />
            )}
          </Button>

          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isRecording
                ? "Listening... click mic to finish & run order"
                : 'Type an order: "Listen and follow orders, arrange your tasks"...'
            }
            disabled={isBusy}
            className="flex-1"
          />

          <Button type="submit" disabled={isBusy || !input.trim()}>
            <Send className="h-4 w-4" />
            Execute
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
