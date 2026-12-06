"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  FileText,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import type { NoteRow, TaskPriority, TaskRow, TaskStatus } from "@/db/schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/ky-client";
import { isTaskOverdue } from "@/lib/task-utils";
import { createNoteSchema, createTaskSchema } from "@/lib/validators";

interface TasksApiResponse {
  tasks: TaskRow[];
  summary: {
    total: number;
    completed: number;
    inProgress: number;
    todo: number;
    overdue: number;
    dueToday: number;
    urgentOpen: number;
    completionRate: number;
  };
}

interface SchedulesApiResponse {
  today: TaskRow[];
  overdue: TaskRow[];
  upcoming: TaskRow[];
}

interface NotesApiResponse {
  notes: NoteRow[];
}

const PRIORITY_BADGE: Record<
  TaskPriority,
  "destructive" | "warning" | "default" | "secondary"
> = {
  urgent: "destructive",
  high: "warning",
  medium: "default",
  low: "secondary",
};

function formatDateBadge(value: Date | string | null | undefined) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function TaskBoard() {
  const queryClient = useQueryClient();
  const [view, setView] = useState<"all" | "today" | "overdue" | "scheduled">("all");
  const [search, setSearch] = useState("");
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);

  // Task form state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [estimatedMinutes, setEstimatedMinutes] = useState("30");
  const [formError, setFormError] = useState<string | null>(null);

  // Note form state
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteTags, setNoteTags] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);

  const tasksQuery = useQuery({
    queryKey: ["tasks", view, search],
    queryFn: async () => {
      const searchParams: Record<string, string> = { view };
      if (search.trim()) searchParams.search = search.trim();
      return apiClient.get("tasks", { searchParams }).json<TasksApiResponse>();
    },
  });

  const schedulesQuery = useQuery({
    queryKey: ["schedules"],
    queryFn: () => apiClient.get("schedules").json<SchedulesApiResponse>(),
  });

  const notesQuery = useQuery({
    queryKey: ["notes"],
    queryFn: () => apiClient.get("notes").json<NotesApiResponse>(),
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["schedules"] });
  };

  const createTaskMutation = useMutation({
    mutationFn: (payload: {
      title: string;
      description?: string;
      priority: TaskPriority;
      dueDate?: string;
      estimatedMinutes?: number;
    }) => apiClient.post("tasks", { json: payload }).json(),
    onSuccess: () => {
      setTitle("");
      setDescription("");
      setPriority("medium");
      setDueDate("");
      setEstimatedMinutes("30");
      setFormError(null);
      setIsTaskDialogOpen(false);
      invalidateAll();
    },
  });

  const updateTaskMutation = useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<{ status: TaskStatus; priority: TaskPriority }>;
    }) => apiClient.patch(`tasks/${id}`, { json: patch }).json(),
    onSuccess: invalidateAll,
  });

  const deleteTaskMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`tasks/${id}`).json(),
    onSuccess: invalidateAll,
  });

  const arrangeMutation = useMutation({
    mutationFn: (payload: {
      strategy: "priority" | "due_date" | "manual";
      orderedIds?: string[];
    }) => apiClient.post("tasks/arrange", { json: payload }).json(),
    onSuccess: invalidateAll,
  });

  const clearCompletedMutation = useMutation({
    mutationFn: () => apiClient.delete("tasks/completed").json(),
    onSuccess: invalidateAll,
  });

  const createNoteMutation = useMutation({
    mutationFn: (payload: { title: string; content: string; tags: string[] }) =>
      apiClient.post("notes", { json: payload }).json(),
    onSuccess: () => {
      setNoteTitle("");
      setNoteContent("");
      setNoteTags("");
      setNoteError(null);
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
    },
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (id: string) => apiClient.delete(`notes/${id}`).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notes"] });
    },
  });

  function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsedDue = dueDate ? new Date(dueDate).toISOString() : undefined;
    const mins = estimatedMinutes ? Number(estimatedMinutes) : undefined;

    const validation = createTaskSchema.safeParse({
      title,
      description: description || undefined,
      priority,
      dueDate: parsedDue,
      scheduledStart: parsedDue,
      estimatedMinutes: Number.isFinite(mins) ? mins : undefined,
    });

    if (!validation.success) {
      setFormError(validation.error.issues[0]?.message ?? "Invalid task fields");
      return;
    }

    createTaskMutation.mutate({
      title: validation.data.title,
      description: validation.data.description ?? undefined,
      priority: validation.data.priority,
      dueDate: parsedDue,
      estimatedMinutes: validation.data.estimatedMinutes ?? undefined,
    });
  }

  function handleCreateNote(e: React.FormEvent) {
    e.preventDefault();
    setNoteError(null);
    const tags = noteTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const validation = createNoteSchema.safeParse({
      title: noteTitle,
      content: noteContent,
      tags,
    });

    if (!validation.success) {
      setNoteError(validation.error.issues[0]?.message ?? "Invalid note fields");
      return;
    }

    createNoteMutation.mutate(validation.data);
  }

  function moveTask(index: number, direction: -1 | 1) {
    const list = tasksQuery.data?.tasks ?? [];
    const target = index + direction;
    if (target < 0 || target >= list.length) return;
    const ids = list.map((t) => t.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    arrangeMutation.mutate({ strategy: "manual", orderedIds: ids });
  }

  const tasks = tasksQuery.data?.tasks ?? [];
  const summary = tasksQuery.data?.summary;
  const notes = notesQuery.data?.notes ?? [];
  const todaySchedule = schedulesQuery.data?.today ?? [];
  const upcomingSchedule = schedulesQuery.data?.upcoming ?? [];

  return (
    <div className="space-y-4">
      {/* KPI Overview Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-zinc-400">Active Queue</p>
          <p className="mt-1 text-2xl font-bold text-white">
            {(summary?.todo ?? 0) + (summary?.inProgress ?? 0)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-400">Urgent Open</p>
          <p className="mt-1 text-2xl font-bold text-red-400">
            {summary?.urgentOpen ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-400">Due Today</p>
          <p className="mt-1 text-2xl font-bold text-blue-400">
            {summary?.dueToday ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-zinc-400">Completion Rate</p>
          <p className="mt-1 text-2xl font-bold text-emerald-400">
            {summary?.completionRate ?? 0}%
          </p>
        </Card>
      </div>

      <Tabs defaultValue="tasks">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="tasks">Tasks ({tasks.length})</TabsTrigger>
            <TabsTrigger value="schedule">
              Schedule ({todaySchedule.length} today)
            </TabsTrigger>
            <TabsTrigger value="notes">Notes ({notes.length})</TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => arrangeMutation.mutate({ strategy: "priority" })}
              disabled={arrangeMutation.isPending || tasks.length === 0}
            >
              <ArrowUpDown className="h-3.5 w-3.5 text-blue-400" />
              Arrange by Priority
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => arrangeMutation.mutate({ strategy: "due_date" })}
              disabled={arrangeMutation.isPending || tasks.length === 0}
            >
              <CalendarClock className="h-3.5 w-3.5 text-emerald-400" />
              Arrange by Schedule
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => clearCompletedMutation.mutate()}
              disabled={
                clearCompletedMutation.isPending || (summary?.completed ?? 0) === 0
              }
            >
              Clear Completed
            </Button>

            <Dialog open={isTaskDialogOpen} onOpenChange={setIsTaskDialogOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="h-4 w-4" />
                  New Task
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Create Task / Scheduled Item</DialogTitle>
                  <DialogDescription>
                    Add a task directly to your Postgres queue or schedule timeline.
                  </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleCreateTask} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="task-title">Title</Label>
                    <Input
                      id="task-title"
                      placeholder="Ship MCP server integration"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="task-desc">Description</Label>
                    <Textarea
                      id="task-desc"
                      placeholder="Optional context, checklist, or acceptance criteria..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Priority</Label>
                      <Select
                        value={priority}
                        onValueChange={(v) => setPriority(v as TaskPriority)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="urgent">Urgent</SelectItem>
                          <SelectItem value="high">High</SelectItem>
                          <SelectItem value="medium">Medium</SelectItem>
                          <SelectItem value="low">Low</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="task-mins">Est. Minutes</Label>
                      <Input
                        id="task-mins"
                        type="number"
                        min={1}
                        max={1440}
                        value={estimatedMinutes}
                        onChange={(e) => setEstimatedMinutes(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="task-due">Due / Schedule Date & Time</Label>
                    <Input
                      id="task-due"
                      type="datetime-local"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                    />
                  </div>

                  {formError && (
                    <p className="text-xs text-red-400">{formError}</p>
                  )}

                  <DialogFooter>
                    <Button
                      type="submit"
                      disabled={createTaskMutation.isPending}
                    >
                      {createTaskMutation.isPending ? "Saving..." : "Create Task"}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* TASKS TAB */}
        <TabsContent value="tasks" className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search tasks by title or notes..."
                className="pl-9"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900/70 p-1">
              {(["all", "today", "overdue", "scheduled"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setView(v)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium capitalize transition cursor-pointer ${
                    view === v
                      ? "bg-blue-600 text-white"
                      : "text-zinc-400 hover:text-zinc-100"
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
          </div>

          <Card>
            <CardContent className="p-3">
              {tasksQuery.isLoading ? (
                <p className="py-10 text-center text-sm text-zinc-400">
                  Loading tasks from PostgreSQL...
                </p>
              ) : tasks.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Sparkles className="mx-auto h-8 w-8 text-blue-400/60" />
                  <p className="text-sm font-medium text-zinc-200">
                    No tasks in this view yet
                  </p>
                  <p className="text-xs text-zinc-400">
                    Create one above or tell the AI Command Bar what you need to get done.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-zinc-800/70">
                  {tasks.map((task, idx) => {
                    const overdue = isTaskOverdue(task);
                    const dueLabel = formatDateBadge(task.dueDate);
                    const isDone = task.status === "completed";

                    return (
                      <div
                        key={task.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-3 px-2 rounded-lg transition hover:bg-zinc-900/70"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateTaskMutation.mutate({
                                id: task.id,
                                patch: {
                                  status: isDone ? "todo" : "completed",
                                },
                              })
                            }
                            className="mt-0.5 text-zinc-400 hover:text-emerald-400 cursor-pointer"
                            title={isDone ? "Reopen task" : "Mark complete"}
                          >
                            {isDone ? (
                              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                            ) : (
                              <Circle className="h-5 w-5" />
                            )}
                          </button>

                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm font-medium ${
                                  isDone
                                    ? "line-through text-zinc-500"
                                    : "text-zinc-100"
                                }`}
                              >
                                {task.title}
                              </span>
                              <Badge variant={PRIORITY_BADGE[task.priority]}>
                                {task.priority}
                              </Badge>
                              {task.status === "in_progress" && (
                                <Badge variant="default">in progress</Badge>
                              )}
                              {overdue && (
                                <Badge variant="destructive">overdue</Badge>
                              )}
                            </div>

                            {task.description && (
                              <p className="text-xs text-zinc-400 line-clamp-2">
                                {task.description}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
                              {dueLabel && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {dueLabel}
                                </span>
                              )}
                              {task.estimatedMinutes && (
                                <span>~{task.estimatedMinutes}m</span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Select
                            value={task.priority}
                            onValueChange={(val) =>
                              updateTaskMutation.mutate({
                                id: task.id,
                                patch: { priority: val as TaskPriority },
                              })
                            }
                          >
                            <SelectTrigger className="h-8 w-[100px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="urgent">Urgent</SelectItem>
                              <SelectItem value="high">High</SelectItem>
                              <SelectItem value="medium">Medium</SelectItem>
                              <SelectItem value="low">Low</SelectItem>
                            </SelectContent>
                          </Select>

                          <Select
                            value={task.status}
                            onValueChange={(val) =>
                              updateTaskMutation.mutate({
                                id: task.id,
                                patch: { status: val as TaskStatus },
                              })
                            }
                          >
                            <SelectTrigger className="h-8 w-[115px] text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="todo">To Do</SelectItem>
                              <SelectItem value="in_progress">In Progress</SelectItem>
                              <SelectItem value="completed">Completed</SelectItem>
                              <SelectItem value="archived">Archived</SelectItem>
                            </SelectContent>
                          </Select>

                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={idx === 0 || arrangeMutation.isPending}
                            onClick={() => moveTask(idx, -1)}
                            title="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={
                              idx === tasks.length - 1 || arrangeMutation.isPending
                            }
                            onClick={() => moveTask(idx, 1)}
                            title="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>

                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-zinc-400 hover:text-red-400"
                            onClick={() => deleteTaskMutation.mutate(task.id)}
                            title="Delete task"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* SCHEDULE TAB */}
        <TabsContent value="schedule" className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <CalendarClock className="h-4 w-4 text-blue-400" />
                Today&apos;s Agenda ({todaySchedule.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {todaySchedule.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  Nothing scheduled for today yet. Ask the AI to schedule tasks!
                </p>
              ) : (
                todaySchedule.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-zinc-100">
                        {item.title}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {formatDateBadge(item.scheduledStart ?? item.dueDate)}
                      </p>
                    </div>
                    <Badge variant={PRIORITY_BADGE[item.priority]}>
                      {item.priority}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Clock className="h-4 w-4 text-emerald-400" />
                Upcoming Deadlines ({upcomingSchedule.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {upcomingSchedule.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  No dated deadlines queued.
                </p>
              ) : (
                upcomingSchedule.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/60 p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-zinc-100">
                        {item.title}
                      </p>
                      <p className="text-xs text-zinc-400">
                        {formatDateBadge(item.dueDate ?? item.scheduledStart)}
                      </p>
                    </div>
                    <Badge variant={PRIORITY_BADGE[item.priority]}>
                      {item.status}
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* NOTES TAB */}
        <TabsContent value="notes" className="grid gap-4 md:grid-cols-3">
          <Card className="md:col-span-1">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4 text-blue-400" />
                Quick Note
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateNote} className="space-y-3">
                <Input
                  placeholder="Note title"
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  required
                />
                <Textarea
                  placeholder="Write context, meeting notes, or ideas..."
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  required
                />
                <Input
                  placeholder="Tags (comma-separated, e.g. sprint, mcp)"
                  value={noteTags}
                  onChange={(e) => setNoteTags(e.target.value)}
                />
                {noteError && (
                  <p className="text-xs text-red-400">{noteError}</p>
                )}
                <Button
                  type="submit"
                  className="w-full"
                  disabled={createNoteMutation.isPending}
                >
                  Save Note
                </Button>
              </form>
            </CardContent>
          </Card>

          <div className="space-y-3 md:col-span-2">
            {notes.length === 0 ? (
              <Card className="p-8 text-center text-sm text-zinc-400">
                No notes yet. Create one on the left or via Claude/ChatGPT MCP (`create_note`).
              </Card>
            ) : (
              notes.map((note) => (
                <Card key={note.id}>
                  <CardContent className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-semibold text-zinc-100">{note.title}</h4>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-zinc-400 hover:text-red-400"
                        onClick={() => deleteNoteMutation.mutate(note.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <p className="whitespace-pre-wrap text-sm text-zinc-300">
                      {note.content}
                    </p>
                    {note.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {note.tags.map((tag) => (
                          <Badge key={tag} variant="secondary">
                            #{tag}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
