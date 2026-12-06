import type { TaskPriority, TaskRow, TaskStatus } from "@/db/schema";

export const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

export const STATUS_WEIGHT: Record<TaskStatus, number> = {
  in_progress: 3,
  todo: 2,
  completed: 1,
  archived: 0,
};

export interface SortableTask {
  id: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: Date | string | null;
  scheduledStart?: Date | string | null;
  sortOrder?: number;
  createdAt: Date | string;
}

function toTimestamp(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  const time = date.getTime();
  return Number.isNaN(time) ? null : time;
}

/**
 * Sort tasks by priority (urgent -> low), active status first, then earliest due date.
 */
export function sortTasksByPriority<T extends SortableTask>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const aDone = a.status === "completed" || a.status === "archived";
    const bDone = b.status === "completed" || b.status === "archived";
    if (aDone !== bDone) return aDone ? 1 : -1;

    const priorityDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    if (priorityDiff !== 0) return priorityDiff;

    const statusDiff = STATUS_WEIGHT[b.status] - STATUS_WEIGHT[a.status];
    if (statusDiff !== 0) return statusDiff;

    const aDue = toTimestamp(a.dueDate);
    const bDue = toTimestamp(b.dueDate);
    if (aDue !== null && bDue !== null && aDue !== bDue) {
      return aDue - bDue;
    }
    if (aDue !== null && bDue === null) return -1;
    if (aDue === null && bDue !== null) return 1;

    const aCreated = toTimestamp(a.createdAt) ?? 0;
    const bCreated = toTimestamp(b.createdAt) ?? 0;
    return aCreated - bCreated;
  });
}

/**
 * Sort tasks by earliest dueDate / scheduledStart first, falling back to priority.
 */
export function sortTasksBySchedule<T extends SortableTask>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const aTime = toTimestamp(a.scheduledStart) ?? toTimestamp(a.dueDate);
    const bTime = toTimestamp(b.scheduledStart) ?? toTimestamp(b.dueDate);
    if (aTime !== null && bTime !== null && aTime !== bTime) {
      return aTime - bTime;
    }
    if (aTime !== null && bTime === null) return -1;
    if (aTime === null && bTime !== null) return 1;
    return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
  });
}

export function isTaskOverdue(
  task: Pick<SortableTask, "dueDate" | "status">,
  referenceDate: Date = new Date()
): boolean {
  if (task.status === "completed" || task.status === "archived") return false;
  const due = toTimestamp(task.dueDate);
  if (due === null) return false;
  return due < referenceDate.getTime();
}

export function isTaskDueToday(
  task: Pick<SortableTask, "dueDate" | "scheduledStart" | "status">,
  referenceDate: Date = new Date()
): boolean {
  if (task.status === "archived") return false;
  const startOfDay = new Date(referenceDate);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(referenceDate);
  endOfDay.setHours(23, 59, 59, 999);

  const checkRange = (ts: number | null) =>
    ts !== null && ts >= startOfDay.getTime() && ts <= endOfDay.getTime();

  return checkRange(toTimestamp(task.scheduledStart)) || checkRange(toTimestamp(task.dueDate));
}

export function computeTaskSummary(items: readonly TaskRow[], now: Date = new Date()) {
  const total = items.length;
  const completed = items.filter((t) => t.status === "completed").length;
  const inProgress = items.filter((t) => t.status === "in_progress").length;
  const todo = items.filter((t) => t.status === "todo").length;
  const overdue = items.filter((t) => isTaskOverdue(t, now)).length;
  const dueToday = items.filter((t) => isTaskDueToday(t, now)).length;
  const urgentOpen = items.filter(
    (t) => t.priority === "urgent" && t.status !== "completed" && t.status !== "archived"
  ).length;

  return {
    total,
    completed,
    inProgress,
    todo,
    overdue,
    dueToday,
    urgentOpen,
    completionRate: total === 0 ? 0 : Math.round((completed / total) * 100),
  };
}
