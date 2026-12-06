import { describe, expect, it } from "vitest";
import type { TaskRow } from "@/db/schema";
import {
  computeTaskSummary,
  isTaskDueToday,
  isTaskOverdue,
  sortTasksByPriority,
  sortTasksBySchedule,
} from "@/lib/task-utils";

function makeTask(overrides: Partial<TaskRow> = {}): TaskRow {
  const now = new Date("2026-12-06T12:00:00Z");
  return {
    id: crypto.randomUUID(),
    userId: "user-1",
    title: "Sample Task",
    description: null,
    priority: "medium",
    status: "todo",
    dueDate: null,
    scheduledStart: null,
    estimatedMinutes: 30,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Task utilities", () => {
  it("sorts tasks by priority with active tasks before completed ones", () => {
    const low = makeTask({ id: "low", priority: "low" });
    const urgent = makeTask({ id: "urgent", priority: "urgent" });
    const doneUrgent = makeTask({
      id: "done-urgent",
      priority: "urgent",
      status: "completed",
    });
    const high = makeTask({ id: "high", priority: "high" });

    const sorted = sortTasksByPriority([low, doneUrgent, high, urgent]);
    expect(sorted.map((t) => t.id)).toEqual(["urgent", "high", "low", "done-urgent"]);
  });

  it("sorts tasks by schedule time first", () => {
    const later = makeTask({
      id: "later",
      scheduledStart: new Date("2026-12-06T16:00:00Z"),
    });
    const earlier = makeTask({
      id: "earlier",
      scheduledStart: new Date("2026-12-06T09:00:00Z"),
    });
    const unscheduled = makeTask({ id: "unscheduled", priority: "urgent" });

    const sorted = sortTasksBySchedule([unscheduled, later, earlier]);
    expect(sorted.map((t) => t.id)).toEqual(["earlier", "later", "unscheduled"]);
  });

  it("detects overdue tasks while ignoring completed ones", () => {
    const ref = new Date("2026-12-06T12:00:00Z");
    const overdue = makeTask({ dueDate: new Date("2026-12-05T12:00:00Z") });
    const completedPast = makeTask({
      dueDate: new Date("2026-12-05T12:00:00Z"),
      status: "completed",
    });
    const future = makeTask({ dueDate: new Date("2026-12-07T12:00:00Z") });

    expect(isTaskOverdue(overdue, ref)).toBe(true);
    expect(isTaskOverdue(completedPast, ref)).toBe(false);
    expect(isTaskOverdue(future, ref)).toBe(false);
  });

  it("detects tasks due today", () => {
    const ref = new Date(2026, 11, 6, 14, 0, 0);
    const todayTask = makeTask({ dueDate: new Date(2026, 11, 6, 18, 0, 0) });
    const tomorrowTask = makeTask({ dueDate: new Date(2026, 11, 7, 9, 0, 0) });

    expect(isTaskDueToday(todayTask, ref)).toBe(true);
    expect(isTaskDueToday(tomorrowTask, ref)).toBe(false);
  });

  it("computes task summary metrics accurately", () => {
    const ref = new Date(2026, 11, 6, 14, 0, 0);
    const tasks: TaskRow[] = [
      makeTask({ priority: "urgent", status: "in_progress", dueDate: new Date(2026, 11, 6, 16, 0, 0) }),
      makeTask({ priority: "high", status: "todo", dueDate: new Date(2026, 11, 4, 10, 0, 0) }),
      makeTask({ priority: "low", status: "completed" }),
      makeTask({ priority: "medium", status: "completed" }),
    ];

    const summary = computeTaskSummary(tasks, ref);
    expect(summary).toEqual({
      total: 4,
      completed: 2,
      inProgress: 1,
      todo: 1,
      overdue: 1,
      dueToday: 1,
      urgentOpen: 1,
      completionRate: 50,
    });
  });
});
