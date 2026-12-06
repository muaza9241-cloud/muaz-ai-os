import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { taskPriorityValues, taskStatusValues } from "@/db/schema";
import {
  arrangeTasksForUser,
  bulkCreateTasksForUser,
  clearCompletedTasksForUser,
  completeTaskForUser,
  createNoteForUser,
  createTaskForUser,
  deleteNoteForUser,
  deleteTaskForUser,
  getDailySummaryForUser,
  getOverdueTasksForUser,
  getTaskById,
  getTodayScheduleForUser,
  listNotesForUser,
  listTasksForUser,
  rescheduleTaskForUser,
  searchNotesForUser,
  updateTaskForUser,
} from "@/lib/task-service";

export const MCP_TOOL_NAMES = [
  "create_task",
  "list_tasks",
  "get_task",
  "update_task",
  "delete_task",
  "complete_task",
  "bulk_create_tasks",
  "prioritize_tasks",
  "get_overdue_tasks",
  "get_today_schedule",
  "reschedule_task",
  "create_note",
  "list_notes",
  "search_notes",
  "delete_note",
  "daily_summary",
  "clear_completed_tasks",
] as const;

function jsonResult(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(message: string) {
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: message,
      },
    ],
  };
}

function parseOptionalDate(value?: string | null): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function createProductivityMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: "muaz-ai-os",
    version: "1.0.0",
  });

  // 1. create_task
  server.registerTool(
    "create_task",
    {
      title: "Create Task",
      description: "Create a new task in Muaz AI OS with optional priority, status, and due/schedule dates.",
      inputSchema: {
        title: z.string().min(1).max(200),
        description: z.string().max(2000).optional(),
        priority: z.enum(taskPriorityValues).default("medium"),
        status: z.enum(taskStatusValues).default("todo"),
        dueDate: z.string().optional().describe("ISO-8601 due date/time"),
        scheduledStart: z.string().optional().describe("ISO-8601 start time"),
        estimatedMinutes: z.number().int().min(1).max(1440).optional(),
      },
    },
    async (args) => {
      const task = await createTaskForUser(userId, {
        title: args.title,
        description: args.description ?? null,
        priority: args.priority,
        status: args.status,
        dueDate: parseOptionalDate(args.dueDate),
        scheduledStart: parseOptionalDate(args.scheduledStart),
        estimatedMinutes: args.estimatedMinutes ?? null,
      });
      return jsonResult({ task });
    }
  );

  // 2. list_tasks
  server.registerTool(
    "list_tasks",
    {
      title: "List Tasks",
      description: "List tasks filtered by status, priority, search text, or schedule view.",
      inputSchema: {
        status: z.enum(taskStatusValues).optional(),
        priority: z.enum(taskPriorityValues).optional(),
        search: z.string().optional(),
        view: z.enum(["all", "today", "overdue", "scheduled"]).optional(),
      },
    },
    async (args) => {
      const tasks = await listTasksForUser(userId, args);
      return jsonResult({ count: tasks.length, tasks });
    }
  );

  // 3. get_task
  server.registerTool(
    "get_task",
    {
      title: "Get Task",
      description: "Fetch a single task by ID.",
      inputSchema: {
        taskId: z.string().min(1),
      },
    },
    async ({ taskId }) => {
      const task = await getTaskById(userId, taskId);
      return task ? jsonResult({ task }) : errorResult(`Task ${taskId} not found.`);
    }
  );

  // 4. update_task
  server.registerTool(
    "update_task",
    {
      title: "Update Task",
      description: "Update fields of an existing task (title, description, priority, status, dueDate, scheduledStart).",
      inputSchema: {
        taskId: z.string().min(1),
        title: z.string().min(1).max(200).optional(),
        description: z.string().max(2000).nullable().optional(),
        priority: z.enum(taskPriorityValues).optional(),
        status: z.enum(taskStatusValues).optional(),
        dueDate: z.string().nullable().optional(),
        scheduledStart: z.string().nullable().optional(),
        estimatedMinutes: z.number().int().min(1).max(1440).nullable().optional(),
      },
    },
    async ({ taskId, dueDate, scheduledStart, ...rest }) => {
      const updated = await updateTaskForUser(userId, taskId, {
        ...rest,
        ...(dueDate !== undefined ? { dueDate: parseOptionalDate(dueDate) } : {}),
        ...(scheduledStart !== undefined
          ? { scheduledStart: parseOptionalDate(scheduledStart) }
          : {}),
      });
      return updated ? jsonResult({ task: updated }) : errorResult(`Task ${taskId} not found.`);
    }
  );

  // 5. delete_task
  server.registerTool(
    "delete_task",
    {
      title: "Delete Task",
      description: "Permanently delete a task by ID.",
      inputSchema: {
        taskId: z.string().min(1),
      },
    },
    async ({ taskId }) => {
      const deleted = await deleteTaskForUser(userId, taskId);
      return deleted ? jsonResult({ deleted }) : errorResult(`Task ${taskId} not found.`);
    }
  );

  // 6. complete_task
  server.registerTool(
    "complete_task",
    {
      title: "Complete Task",
      description: "Mark a task as completed by ID.",
      inputSchema: {
        taskId: z.string().min(1),
      },
    },
    async ({ taskId }) => {
      const updated = await completeTaskForUser(userId, taskId);
      return updated ? jsonResult({ task: updated }) : errorResult(`Task ${taskId} not found.`);
    }
  );

  // 7. bulk_create_tasks
  server.registerTool(
    "bulk_create_tasks",
    {
      title: "Bulk Create Tasks",
      description: "Create multiple tasks in a single batch.",
      inputSchema: {
        tasks: z
          .array(
            z.object({
              title: z.string().min(1).max(200),
              description: z.string().max(2000).optional(),
              priority: z.enum(taskPriorityValues).default("medium"),
              status: z.enum(taskStatusValues).default("todo"),
              dueDate: z.string().optional(),
              scheduledStart: z.string().optional(),
              estimatedMinutes: z.number().int().min(1).max(1440).optional(),
            })
          )
          .min(1)
          .max(50),
      },
    },
    async ({ tasks: items }) => {
      const created = await bulkCreateTasksForUser(
        userId,
        items.map((item) => ({
          title: item.title,
          description: item.description ?? null,
          priority: item.priority,
          status: item.status,
          dueDate: parseOptionalDate(item.dueDate),
          scheduledStart: parseOptionalDate(item.scheduledStart),
          estimatedMinutes: item.estimatedMinutes ?? null,
        }))
      );
      return jsonResult({ createdCount: created.length, tasks: created });
    }
  );

  // 8. prioritize_tasks
  server.registerTool(
    "prioritize_tasks",
    {
      title: "Prioritize Tasks",
      description: "Arrange and persist task ordering by priority, due date, or manual orderedIds.",
      inputSchema: {
        strategy: z.enum(["priority", "due_date", "manual"]).default("priority"),
        orderedIds: z.array(z.string().min(1)).optional(),
      },
    },
    async ({ strategy, orderedIds }) => {
      const arranged = await arrangeTasksForUser(userId, strategy, orderedIds);
      return jsonResult({ strategy, count: arranged.length, tasks: arranged });
    }
  );

  // 9. get_overdue_tasks
  server.registerTool(
    "get_overdue_tasks",
    {
      title: "Get Overdue Tasks",
      description: "Retrieve all open tasks whose due date has already passed.",
      inputSchema: {},
    },
    async () => {
      const overdue = await getOverdueTasksForUser(userId);
      return jsonResult({ count: overdue.length, tasks: overdue });
    }
  );

  // 10. get_today_schedule
  server.registerTool(
    "get_today_schedule",
    {
      title: "Get Today's Schedule",
      description: "Get all tasks due or scheduled for today ordered chronologically.",
      inputSchema: {},
    },
    async () => {
      const today = await getTodayScheduleForUser(userId);
      return jsonResult({ count: today.length, tasks: today });
    }
  );

  // 11. reschedule_task
  server.registerTool(
    "reschedule_task",
    {
      title: "Reschedule Task",
      description: "Update the dueDate and optional scheduledStart of a task.",
      inputSchema: {
        taskId: z.string().min(1),
        dueDate: z.string().nullable().describe("New ISO-8601 due date or null to clear"),
        scheduledStart: z.string().nullable().optional(),
      },
    },
    async ({ taskId, dueDate, scheduledStart }) => {
      const updated = await rescheduleTaskForUser(
        userId,
        taskId,
        parseOptionalDate(dueDate),
        scheduledStart !== undefined ? parseOptionalDate(scheduledStart) : undefined
      );
      return updated ? jsonResult({ task: updated }) : errorResult(`Task ${taskId} not found.`);
    }
  );

  // 12. create_note
  server.registerTool(
    "create_note",
    {
      title: "Create Note",
      description: "Save a markdown or plain-text productivity note with optional tags.",
      inputSchema: {
        title: z.string().min(1).max(200),
        content: z.string().min(1).max(20000),
        tags: z.array(z.string().min(1).max(40)).max(20).default([]),
      },
    },
    async (args) => {
      const note = await createNoteForUser(userId, args);
      return jsonResult({ note });
    }
  );

  // 13. list_notes
  server.registerTool(
    "list_notes",
    {
      title: "List Notes",
      description: "List all saved notes for the user ordered by most recently updated.",
      inputSchema: {},
    },
    async () => {
      const notes = await listNotesForUser(userId);
      return jsonResult({ count: notes.length, notes });
    }
  );

  // 14. search_notes
  server.registerTool(
    "search_notes",
    {
      title: "Search Notes",
      description: "Search notes by keyword across title and content.",
      inputSchema: {
        query: z.string().min(1).max(200),
      },
    },
    async ({ query }) => {
      const notes = await searchNotesForUser(userId, query);
      return jsonResult({ query, count: notes.length, notes });
    }
  );

  // 15. delete_note
  server.registerTool(
    "delete_note",
    {
      title: "Delete Note",
      description: "Delete a note permanently by ID.",
      inputSchema: {
        noteId: z.string().min(1),
      },
    },
    async ({ noteId }) => {
      const deleted = await deleteNoteForUser(userId, noteId);
      return deleted ? jsonResult({ deleted }) : errorResult(`Note ${noteId} not found.`);
    }
  );

  // 16. daily_summary
  server.registerTool(
    "daily_summary",
    {
      title: "Daily Summary",
      description: "Generate a daily productivity summary including completion stats, top priority tasks, today's schedule, overdue tasks, and recent notes.",
      inputSchema: {},
    },
    async () => {
      const summary = await getDailySummaryForUser(userId);
      return jsonResult(summary);
    }
  );

  // 17. clear_completed_tasks
  server.registerTool(
    "clear_completed_tasks",
    {
      title: "Clear Completed Tasks",
      description: "Delete all tasks currently marked as completed.",
      inputSchema: {},
    },
    async () => {
      const deletedCount = await clearCompletedTasksForUser(userId);
      return jsonResult({ deletedCount });
    }
  );

  return server;
}
