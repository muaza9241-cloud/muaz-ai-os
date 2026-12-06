import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { generateText, stepCountIs, tool } from "ai";
import { z } from "zod";
import { taskPriorityValues, taskStatusValues } from "@/db/schema";
import {
  arrangeTasksForUser,
  createTaskForUser,
  deleteTaskForUser,
  listTasksForUser,
  updateTaskForUser,
} from "@/lib/task-service";
import type { AiProviderMode } from "@/lib/validators";

export interface ExecutedToolAction {
  toolName: string;
  input: unknown;
  output: unknown;
}

export interface RunAssistantParams {
  userId: string;
  message: string;
  mode?: AiProviderMode;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}

export interface RunAssistantResult {
  reply: string;
  provider: AiProviderMode;
  model: string;
  toolActions: ExecutedToolAction[];
}

const EXCLUDED_GROQ_MODEL_PATTERN =
  /whisper|guard|tts|playai|orpheus|safeguard|moderation|embed|rerank/i;

export const GROQ_PREFERRED_CHAT_MODELS = [
  "openai/gpt-oss-120b",
  "openai/gpt-oss-20b",
  "qwen/qwen3-32b",
  "llama-3.1-8b-instant",
  "llama-3.3-70b-versatile",
] as const;

interface GroqModelsCache {
  apiKey: string;
  models: string[];
  expiresAt: number;
}

let groqModelsCache: GroqModelsCache | null = null;
const GROQ_MODELS_CACHE_TTL_MS = 5 * 60 * 1000;

export function clearGroqModelsCache() {
  groqModelsCache = null;
}

export function selectGroqChatModels(
  models: Array<{ id: string; active?: boolean }>
): string[] {
  const uniqueActive = Array.from(
    new Set(
      models
        .filter(
          (m) => m.active !== false && !EXCLUDED_GROQ_MODEL_PATTERN.test(m.id)
        )
        .map((m) => m.id)
    )
  );

  const preferred = GROQ_PREFERRED_CHAT_MODELS.filter((id) =>
    uniqueActive.includes(id)
  );
  const remaining = uniqueActive.filter(
    (id) => !(GROQ_PREFERRED_CHAT_MODELS as readonly string[]).includes(id)
  );

  return [...preferred, ...remaining];
}

export function isGroqModelNotFoundError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as Record<string, unknown>;
  const textParts = [
    typeof record.message === "string" ? record.message : "",
    typeof record.responseBody === "string" ? record.responseBody : "",
    record.data ? JSON.stringify(record.data) : "",
    record.cause && typeof record.cause === "object"
      ? JSON.stringify(record.cause)
      : "",
  ]
    .join(" ")
    .toLowerCase();

  return (
    textParts.includes("model_not_found") ||
    textParts.includes("does not exist") ||
    textParts.includes("model has been decommissioned")
  );
}

export async function fetchAvailableGroqChatModels(
  apiKey: string,
  forceRefresh = false
): Promise<string[]> {
  if (
    !forceRefresh &&
    groqModelsCache &&
    groqModelsCache.apiKey === apiKey &&
    groqModelsCache.expiresAt > Date.now()
  ) {
    return groqModelsCache.models;
  }

  try {
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      return [...GROQ_PREFERRED_CHAT_MODELS];
    }

    const payload = (await response.json()) as {
      data?: Array<{ id: string; active?: boolean }>;
    };
    const selected = selectGroqChatModels(payload.data ?? []);
    if (selected.length === 0) {
      return [...GROQ_PREFERRED_CHAT_MODELS];
    }

    groqModelsCache = {
      apiKey,
      models: selected,
      expiresAt: Date.now() + GROQ_MODELS_CACHE_TTL_MS,
    };
    return selected;
  } catch {
    return [...GROQ_PREFERRED_CHAT_MODELS];
  }
}

export function getDefaultAiProvider(): AiProviderMode {
  return process.env.GROQ_API_KEY ? "groq" : "openrouter";
}

async function resolveCandidateModels(
  mode: AiProviderMode
): Promise<Array<{ model: ReturnType<ReturnType<typeof createOpenAI>["chat"]> | ReturnType<ReturnType<typeof createGoogleGenerativeAI>>; modelId: string }>> {
  if (mode === "groq") {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      throw new Error("GROQ_API_KEY is not configured.");
    }
    const groq = createOpenAI({
      name: "groq",
      baseURL: "https://api.groq.com/openai/v1",
      apiKey,
    });

    const envOverride = process.env.GROQ_MODEL?.trim();
    const discovered = await fetchAvailableGroqChatModels(apiKey);
    const orderedIds = Array.from(
      new Set(envOverride ? [envOverride, ...discovered] : discovered)
    );

    return orderedIds.map((modelId) => ({
      model: groq.chat(modelId),
      modelId,
    }));
  }

  if (mode === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured.");
    }
    const google = createGoogleGenerativeAI({ apiKey });
    const modelId = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    return [
      {
        model: google(modelId),
        modelId,
      },
    ];
  }

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) {
    throw new Error("OPENROUTER_API_KEY is not configured.");
  }

  const openrouter = createOpenAI({
    name: "openrouter",
    baseURL: "https://openrouter.ai/api/v1",
    apiKey,
    headers: {
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
      "X-Title": "Muaz AI OS",
    },
  });

  const modelId = process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini";
  return [
    {
      model: openrouter.chat(modelId),
      modelId,
    },
  ];
}

export async function runTaskAssistant(
  params: RunAssistantParams
): Promise<RunAssistantResult> {
  const resolvedMode = params.mode ?? getDefaultAiProvider();
  const { userId, message, history = [] } = params;
  const candidates = await resolveCandidateModels(resolvedMode);
  const toolActions: ExecutedToolAction[] = [];

  const assistantTools = {
    createTask: tool({
      description:
        "Create a new task or scheduled item in the user's productivity OS database.",
      inputSchema: z.object({
        title: z.string().min(1).describe("Concise task title"),
        description: z.string().optional().describe("Optional task details"),
        priority: z.enum(taskPriorityValues).default("medium"),
        status: z.enum(taskStatusValues).default("todo"),
        dueDate: z
          .string()
          .optional()
          .describe("ISO-8601 due date/time if specified by the user"),
        scheduledStart: z
          .string()
          .optional()
          .describe("ISO-8601 start time for calendar scheduling"),
        estimatedMinutes: z
          .number()
          .int()
          .min(1)
          .max(1440)
          .optional()
          .describe("Estimated duration in minutes"),
      }),
      execute: async (input) => {
        const created = await createTaskForUser(userId, {
          title: input.title,
          description: input.description ?? null,
          priority: input.priority,
          status: input.status,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          scheduledStart: input.scheduledStart ? new Date(input.scheduledStart) : null,
          estimatedMinutes: input.estimatedMinutes ?? null,
        });
        toolActions.push({ toolName: "createTask", input, output: created });
        return created;
      },
    }),

    listTasks: tool({
      description:
        "List the user's current tasks, optionally filtered by status, priority, or view.",
      inputSchema: z.object({
        status: z.enum(taskStatusValues).optional(),
        priority: z.enum(taskPriorityValues).optional(),
        view: z.enum(["all", "today", "overdue", "scheduled"]).optional(),
      }),
      execute: async (input) => {
        const rows = await listTasksForUser(userId, input);
        toolActions.push({
          toolName: "listTasks",
          input,
          output: { count: rows.length, tasks: rows },
        });
        return rows;
      },
    }),

    updateTaskStatus: tool({
      description:
        "Update a task's status, priority, title, or due date. Call listTasks first if you need the task ID.",
      inputSchema: z.object({
        taskId: z.string().min(1).describe("The ID of the task to update"),
        status: z.enum(taskStatusValues).optional(),
        priority: z.enum(taskPriorityValues).optional(),
        title: z.string().min(1).optional(),
        dueDate: z.string().optional().nullable(),
      }),
      execute: async (input) => {
        const updated = await updateTaskForUser(userId, input.taskId, {
          status: input.status,
          priority: input.priority,
          title: input.title,
          dueDate:
            input.dueDate === undefined
              ? undefined
              : input.dueDate
                ? new Date(input.dueDate)
                : null,
        });
        toolActions.push({
          toolName: "updateTaskStatus",
          input,
          output: updated ?? { error: "Task not found" },
        });
        return updated ?? { error: "Task not found" };
      },
    }),

    arrangeTasksByPriority: tool({
      description:
        "Automatically arrange and persist the user's task order by priority, due date, or an explicit list of task IDs.",
      inputSchema: z.object({
        strategy: z
          .enum(["priority", "due_date", "manual"])
          .default("priority")
          .describe("Ordering strategy to apply"),
        orderedIds: z
          .array(z.string())
          .optional()
          .describe("Exact task IDs in desired order when strategy is manual"),
      }),
      execute: async (input) => {
        const arranged = await arrangeTasksForUser(
          userId,
          input.strategy,
          input.orderedIds
        );
        toolActions.push({
          toolName: "arrangeTasksByPriority",
          input,
          output: { count: arranged.length },
        });
        return {
          arrangedCount: arranged.length,
          tasks: arranged.map((t) => ({
            id: t.id,
            title: t.title,
            priority: t.priority,
            status: t.status,
            sortOrder: t.sortOrder,
          })),
        };
      },
    }),

    deleteTask: tool({
      description: "Delete a task permanently by its task ID.",
      inputSchema: z.object({
        taskId: z.string().min(1).describe("The ID of the task to delete"),
      }),
      execute: async (input) => {
        const deleted = await deleteTaskForUser(userId, input.taskId);
        toolActions.push({
          toolName: "deleteTask",
          input,
          output: deleted ?? { error: "Task not found" },
        });
        return deleted ?? { error: "Task not found" };
      },
    }),
  };

  const nowIso = new Date().toISOString();
  const systemPrompt = [
    "You are Muaz AI OS, a decisive and structured executive productivity assistant.",
    `Current ISO timestamp: ${nowIso}.`,
    "You manage the user's real tasks and schedule using the provided database tools.",
    "When the user gives natural language or voice orders (for example: 'arrange my tasks', 'prioritize urgent work', 'mark X complete', 'schedule a meeting tomorrow at 2pm', or 'clean up finished items'), ALWAYS inspect or modify tasks via tools rather than only giving advice.",
    "If you need to know existing task IDs before updating, deleting, or arranging, call listTasks first.",
    "After completing tool calls, summarize the exact changes concisely and clearly.",
  ].join(" ");

  const chatMessages = [
    ...history.map((item) => ({
      role: item.role,
      content: item.content,
    })),
    { role: "user" as const, content: message },
  ];

  const maxAttempts = resolvedMode === "groq" ? Math.min(candidates.length, 4) : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidate = candidates[attempt];
    const startToolCount = toolActions.length;

    try {
      const result = await generateText({
        model: candidate.model,
        system: systemPrompt,
        messages: chatMessages,
        tools: assistantTools,
        stopWhen: stepCountIs(6),
      });

      return {
        reply: result.text || "Done. Your tasks have been updated.",
        provider: resolvedMode,
        model: candidate.modelId,
        toolActions,
      };
    } catch (err) {
      lastError = err;
      // Roll back any partial tool action logs from a failed attempt before retrying
      toolActions.length = startToolCount;

      if (
        resolvedMode === "groq" &&
        isGroqModelNotFoundError(err) &&
        attempt + 1 < maxAttempts
      ) {
        clearGroqModelsCache();
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to generate AI response.");
}

export async function transcribeWithGemini(
  audioBuffer: ArrayBuffer,
  mimeType: string
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const google = createGoogleGenerativeAI({ apiKey });
  const modelId = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const result = await generateText({
    model: google(modelId),
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "Transcribe this spoken voice command accurately into plain text only. Do not add commentary or quotes.",
          },
          {
            type: "file",
            data: new Uint8Array(audioBuffer),
            mediaType: mimeType || "audio/webm",
          },
        ],
      },
    ],
  });

  return result.text.trim();
}
