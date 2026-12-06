import { and, asc, desc, eq, ilike, or } from "drizzle-orm";
import {
  db,
  notes,
  tasks,
  type NoteRow,
  type TaskPriority,
  type TaskRow,
  type TaskStatus,
} from "@/db";
import {
  computeTaskSummary,
  isTaskDueToday,
  isTaskOverdue,
  sortTasksByPriority,
  sortTasksBySchedule,
} from "@/lib/task-utils";
import type { CreateNoteInput, CreateTaskInput, UpdateTaskInput } from "@/lib/validators";

export interface TaskFilter {
  status?: TaskStatus;
  priority?: TaskPriority;
  search?: string;
  view?: "all" | "today" | "overdue" | "scheduled";
}

export async function listTasksForUser(
  userId: string,
  filter?: TaskFilter
): Promise<TaskRow[]> {
  const conditions = [eq(tasks.userId, userId)];

  if (filter?.status) {
    conditions.push(eq(tasks.status, filter.status));
  }
  if (filter?.priority) {
    conditions.push(eq(tasks.priority, filter.priority));
  }
  if (filter?.search) {
    const pattern = `%${filter.search}%`;
    const searchCond = or(ilike(tasks.title, pattern), ilike(tasks.description, pattern));
    if (searchCond) conditions.push(searchCond);
  }

  const rows = await db
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(asc(tasks.sortOrder), desc(tasks.createdAt));

  if (filter?.view === "today") {
    return sortTasksBySchedule(rows.filter((row) => isTaskDueToday(row)));
  }
  if (filter?.view === "overdue") {
    return sortTasksByPriority(rows.filter((row) => isTaskOverdue(row)));
  }
  if (filter?.view === "scheduled") {
    return sortTasksBySchedule(rows.filter((row) => row.dueDate || row.scheduledStart));
  }

  return rows;
}

export async function getTaskById(userId: string, taskId: string): Promise<TaskRow | null> {
  const [row] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function createTaskForUser(
  userId: string,
  input: CreateTaskInput
): Promise<TaskRow> {
  const existing = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.userId, userId));

  const [created] = await db
    .insert(tasks)
    .values({
      userId,
      title: input.title,
      description: input.description ?? null,
      priority: input.priority ?? "medium",
      status: input.status ?? "todo",
      dueDate: input.dueDate ?? null,
      scheduledStart: input.scheduledStart ?? null,
      estimatedMinutes: input.estimatedMinutes ?? null,
      sortOrder: input.sortOrder ?? existing.length,
    })
    .returning();

  return created;
}

export async function bulkCreateTasksForUser(
  userId: string,
  items: CreateTaskInput[]
): Promise<TaskRow[]> {
  if (items.length === 0) return [];

  const existing = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(eq(tasks.userId, userId));

  const startOrder = existing.length;

  const created = await db
    .insert(tasks)
    .values(
      items.map((item, idx) => ({
        userId,
        title: item.title,
        description: item.description ?? null,
        priority: item.priority ?? "medium",
        status: item.status ?? "todo",
        dueDate: item.dueDate ?? null,
        scheduledStart: item.scheduledStart ?? null,
        estimatedMinutes: item.estimatedMinutes ?? null,
        sortOrder: item.sortOrder ?? startOrder + idx,
      }))
    )
    .returning();

  return created;
}

export async function updateTaskForUser(
  userId: string,
  taskId: string,
  input: UpdateTaskInput
): Promise<TaskRow | null> {
  const updatePayload: Partial<typeof tasks.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (input.title !== undefined) updatePayload.title = input.title;
  if (input.description !== undefined) updatePayload.description = input.description;
  if (input.priority !== undefined) updatePayload.priority = input.priority;
  if (input.status !== undefined) updatePayload.status = input.status;
  if (input.dueDate !== undefined) updatePayload.dueDate = input.dueDate;
  if (input.scheduledStart !== undefined) updatePayload.scheduledStart = input.scheduledStart;
  if (input.estimatedMinutes !== undefined) updatePayload.estimatedMinutes = input.estimatedMinutes;
  if (input.sortOrder !== undefined) updatePayload.sortOrder = input.sortOrder;

  const [updated] = await db
    .update(tasks)
    .set(updatePayload)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
    .returning();

  return updated ?? null;
}

export async function completeTaskForUser(userId: string, taskId: string): Promise<TaskRow | null> {
  return updateTaskForUser(userId, taskId, { status: "completed" });
}

export async function deleteTaskForUser(userId: string, taskId: string): Promise<TaskRow | null> {
  const [deleted] = await db
    .delete(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
    .returning();
  return deleted ?? null;
}

export async function arrangeTasksForUser(
  userId: string,
  strategy: "priority" | "due_date" | "manual" = "priority",
  orderedIds?: string[]
): Promise<TaskRow[]> {
  const userTasks = await listTasksForUser(userId);
  if (userTasks.length === 0) return [];

  let arranged: TaskRow[];
  if (strategy === "manual" && orderedIds && orderedIds.length > 0) {
    const byId = new Map(userTasks.map((t) => [t.id, t]));
    const picked: TaskRow[] = [];
    const seen = new Set<string>();
    for (const id of orderedIds) {
      const task = byId.get(id);
      if (task && !seen.has(id)) {
        picked.push(task);
        seen.add(id);
      }
    }
    for (const task of userTasks) {
      if (!seen.has(task.id)) picked.push(task);
    }
    arranged = picked;
  } else if (strategy === "due_date") {
    arranged = sortTasksBySchedule(userTasks);
  } else {
    arranged = sortTasksByPriority(userTasks);
  }

  const now = new Date();
  await Promise.all(
    arranged.map((task, idx) =>
      db
        .update(tasks)
        .set({ sortOrder: idx, updatedAt: now })
        .where(and(eq(tasks.id, task.id), eq(tasks.userId, userId)))
    )
  );

  return arranged.map((task, idx) => ({ ...task, sortOrder: idx, updatedAt: now }));
}

export async function getOverdueTasksForUser(userId: string): Promise<TaskRow[]> {
  return listTasksForUser(userId, { view: "overdue" });
}

export async function getTodayScheduleForUser(userId: string): Promise<TaskRow[]> {
  return listTasksForUser(userId, { view: "today" });
}

export async function rescheduleTaskForUser(
  userId: string,
  taskId: string,
  dueDate: Date | null,
  scheduledStart?: Date | null
): Promise<TaskRow | null> {
  return updateTaskForUser(userId, taskId, {
    dueDate,
    ...(scheduledStart !== undefined ? { scheduledStart } : {}),
  });
}

export async function clearCompletedTasksForUser(userId: string): Promise<number> {
  const deleted = await db
    .delete(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.status, "completed")))
    .returning({ id: tasks.id });
  return deleted.length;
}

export async function createNoteForUser(
  userId: string,
  input: CreateNoteInput
): Promise<NoteRow> {
  const [created] = await db
    .insert(notes)
    .values({
      userId,
      title: input.title,
      content: input.content,
      tags: input.tags ?? [],
    })
    .returning();
  return created;
}

export async function listNotesForUser(userId: string): Promise<NoteRow[]> {
  return db
    .select()
    .from(notes)
    .where(eq(notes.userId, userId))
    .orderBy(desc(notes.updatedAt));
}

export async function searchNotesForUser(userId: string, query: string): Promise<NoteRow[]> {
  const pattern = `%${query}%`;
  return db
    .select()
    .from(notes)
    .where(
      and(
        eq(notes.userId, userId),
        or(ilike(notes.title, pattern), ilike(notes.content, pattern))
      )
    )
    .orderBy(desc(notes.updatedAt));
}

export async function deleteNoteForUser(userId: string, noteId: string): Promise<NoteRow | null> {
  const [deleted] = await db
    .delete(notes)
    .where(and(eq(notes.id, noteId), eq(notes.userId, userId)))
    .returning();
  return deleted ?? null;
}

export async function getDailySummaryForUser(userId: string) {
  const [userTasks, userNotes] = await Promise.all([
    listTasksForUser(userId),
    listNotesForUser(userId),
  ]);
  const summary = computeTaskSummary(userTasks);
  const topPriorityTasks = sortTasksByPriority(
    userTasks.filter((t) => t.status !== "completed" && t.status !== "archived")
  ).slice(0, 5);
  const todaySchedule = userTasks.filter((t) => isTaskDueToday(t));
  const overdueTasks = userTasks.filter((t) => isTaskOverdue(t));

  return {
    stats: summary,
    topPriorityTasks,
    todaySchedule,
    overdueTasks,
    notesCount: userNotes.length,
    recentNotes: userNotes.slice(0, 3),
  };
}
