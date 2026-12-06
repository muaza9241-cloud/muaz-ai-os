import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { handle } from "hono/vercel";
import { auth } from "@/lib/auth";
import {
  getDefaultAiProvider,
  runTaskAssistant,
  transcribeWithGemini,
} from "@/lib/ai-agent";
import { computeTaskSummary, sortTasksBySchedule } from "@/lib/task-utils";
import {
  arrangeTasksForUser,
  clearCompletedTasksForUser,
  createNoteForUser,
  createTaskForUser,
  deleteNoteForUser,
  deleteTaskForUser,
  listNotesForUser,
  listTasksForUser,
  updateTaskForUser,
} from "@/lib/task-service";
import {
  aiChatRequestSchema,
  arrangeTasksSchema,
  createNoteSchema,
  createTaskSchema,
  taskFilterQuerySchema,
  updateTaskSchema,
} from "@/lib/validators";

type Variables = {
  userId: string;
  userEmail: string;
  userName: string;
};

const app = new Hono<{ Variables: Variables }>().basePath("/api");

// Public health check
app.get("/health", (c) => {
  return c.json({
    status: "ok",
    service: "muaz-ai-os",
    timestamp: new Date().toISOString(),
    defaultProvider: getDefaultAiProvider(),
    groqModel: process.env.GROQ_MODEL?.trim() || "auto",
    providers: {
      groq: Boolean(process.env.GROQ_API_KEY),
      openrouter: Boolean(process.env.OPENROUTER_API_KEY),
      gemini: Boolean(process.env.GEMINI_API_KEY),
    },
  });
});

// Require authenticated Better Auth session for all protected API routes
app.use("/*", async (c, next) => {
  if (c.req.path === "/api/health") {
    return next();
  }

  const session = await auth.api.getSession({
    headers: c.req.raw.headers,
  });

  if (!session?.user?.id) {
    return c.json({ error: "Unauthorized. Please sign in first." }, 401);
  }

  c.set("userId", session.user.id);
  c.set("userEmail", session.user.email);
  c.set("userName", session.user.name);
  return next();
});

// Tasks CRUD & arrangement
app.get("/tasks", zValidator("query", taskFilterQuerySchema), async (c) => {
  const userId = c.get("userId");
  const filter = c.req.valid("query");
  const items = await listTasksForUser(userId, filter);
  return c.json({
    tasks: items,
    summary: computeTaskSummary(items),
  });
});

app.post("/tasks", zValidator("json", createTaskSchema), async (c) => {
  const userId = c.get("userId");
  const input = c.req.valid("json");
  const created = await createTaskForUser(userId, input);
  return c.json({ task: created }, 201);
});

app.post("/tasks/arrange", zValidator("json", arrangeTasksSchema), async (c) => {
  const userId = c.get("userId");
  const { strategy, orderedIds } = c.req.valid("json");
  const arranged = await arrangeTasksForUser(userId, strategy, orderedIds);
  return c.json({ tasks: arranged, strategy });
});

app.delete("/tasks/completed", async (c) => {
  const userId = c.get("userId");
  const deletedCount = await clearCompletedTasksForUser(userId);
  return c.json({ deletedCount });
});

app.patch("/tasks/:id", zValidator("json", updateTaskSchema), async (c) => {
  const userId = c.get("userId");
  const taskId = c.req.param("id");
  const input = c.req.valid("json");
  const updated = await updateTaskForUser(userId, taskId, input);
  if (!updated) {
    return c.json({ error: "Task not found" }, 404);
  }
  return c.json({ task: updated });
});

app.delete("/tasks/:id", async (c) => {
  const userId = c.get("userId");
  const taskId = c.req.param("id");
  const deleted = await deleteTaskForUser(userId, taskId);
  if (!deleted) {
    return c.json({ error: "Task not found" }, 404);
  }
  return c.json({ task: deleted });
});

// Schedules overview
app.get("/schedules", async (c) => {
  const userId = c.get("userId");
  const allTasks = await listTasksForUser(userId);
  const today = await listTasksForUser(userId, { view: "today" });
  const overdue = await listTasksForUser(userId, { view: "overdue" });
  const upcoming = sortTasksBySchedule(
    allTasks.filter(
      (t) =>
        t.status !== "completed" &&
        t.status !== "archived" &&
        (t.dueDate !== null || t.scheduledStart !== null)
    )
  );

  return c.json({
    today,
    overdue,
    upcoming,
    summary: computeTaskSummary(allTasks),
  });
});

// Notes endpoints
app.get("/notes", async (c) => {
  const userId = c.get("userId");
  const items = await listNotesForUser(userId);
  return c.json({ notes: items });
});

app.post("/notes", zValidator("json", createNoteSchema), async (c) => {
  const userId = c.get("userId");
  const input = c.req.valid("json");
  const created = await createNoteForUser(userId, input);
  return c.json({ note: created }, 201);
});

app.delete("/notes/:id", async (c) => {
  const userId = c.get("userId");
  const noteId = c.req.param("id");
  const deleted = await deleteNoteForUser(userId, noteId);
  if (!deleted) {
    return c.json({ error: "Note not found" }, 404);
  }
  return c.json({ note: deleted });
});

// AI Command / Chat Gateway (Groq, OpenRouter, or Gemini via Vercel AI SDK)
app.post("/ai/chat", zValidator("json", aiChatRequestSchema), async (c) => {
  const userId = c.get("userId");
  const { message, mode, history } = c.req.valid("json");
  const resolvedMode = mode ?? getDefaultAiProvider();

  try {
    const response = await runTaskAssistant({
      userId,
      message,
      mode: resolvedMode,
      history,
    });
    const latestTasks = await listTasksForUser(userId);
    return c.json({
      ...response,
      tasks: latestTasks,
    });
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Failed to execute AI command";
    const status = errorMessage.includes("not configured") ? 503 : 500;
    return c.json({ error: errorMessage }, status);
  }
});

// Groq Whisper Voice Transcription (with Gemini multimodal fallback)
app.post("/voice/transcribe", async (c) => {
  const formData = await c.req.formData();
  const audioFile = formData.get("audio");

  if (!(audioFile instanceof File)) {
    return c.json({ error: "Missing 'audio' file in multipart form-data." }, 400);
  }

  const groqKey = process.env.GROQ_API_KEY;
  if (groqKey) {
    const groqForm = new FormData();
    groqForm.append("file", audioFile, audioFile.name || "voice-command.webm");
    groqForm.append("model", process.env.GROQ_WHISPER_MODEL || "whisper-large-v3-turbo");
    groqForm.append("response_format", "json");

    const groqRes = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${groqKey}`,
        },
        body: groqForm,
      }
    );

    if (!groqRes.ok) {
      const detail = await groqRes.text();
      return c.json(
        { error: `Groq transcription failed (${groqRes.status}): ${detail}` },
        502
      );
    }

    const payload = (await groqRes.json()) as { text?: string };
    return c.json({
      text: payload.text?.trim() ?? "",
      provider: "groq-whisper",
    });
  }

  if (process.env.GEMINI_API_KEY) {
    const buf = await audioFile.arrayBuffer();
    const text = await transcribeWithGemini(buf, audioFile.type || "audio/webm");
    return c.json({
      text,
      provider: "gemini",
    });
  }

  return c.json(
    {
      error:
        "Neither GROQ_API_KEY nor GEMINI_API_KEY is configured for voice transcription.",
    },
    503
  );
});

export const GET = handle(app);
export const POST = handle(app);
export const PUT = handle(app);
export const PATCH = handle(app);
export const DELETE = handle(app);
export const OPTIONS = handle(app);
