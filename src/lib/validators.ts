import { z } from "zod";
import { taskPriorityValues, taskStatusValues } from "@/db/schema";

export const taskPrioritySchema = z.enum(taskPriorityValues);
export const taskStatusSchema = z.enum(taskStatusValues);

const optionalIsoDateSchema = z
  .union([
    z.date(),
    z.string().datetime({ offset: true }),
    z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    z.literal(""),
  ])
  .nullable()
  .transform((val) => {
    if (!val) return null;
    if (val instanceof Date) return val;
    const parsed = new Date(val);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  })
  .optional();

export const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title is required").max(200),
  description: z.string().trim().max(2000).optional().nullable(),
  priority: taskPrioritySchema.default("medium"),
  status: taskStatusSchema.default("todo"),
  dueDate: optionalIsoDateSchema,
  scheduledStart: optionalIsoDateSchema,
  estimatedMinutes: z.number().int().min(1).max(1440).optional().nullable(),
  sortOrder: z.number().int().min(0).optional(),
});

export const updateTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title cannot be empty").max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  priority: taskPrioritySchema.optional(),
  status: taskStatusSchema.optional(),
  dueDate: optionalIsoDateSchema,
  scheduledStart: optionalIsoDateSchema,
  estimatedMinutes: z.number().int().min(1).max(1440).optional().nullable(),
  sortOrder: z.number().int().min(0).optional(),
});

export const arrangeTasksSchema = z.object({
  strategy: z.enum(["priority", "due_date", "manual"]).default("priority"),
  orderedIds: z.array(z.string().min(1)).optional(),
});

export const taskFilterQuerySchema = z.object({
  status: taskStatusSchema.optional(),
  priority: taskPrioritySchema.optional(),
  search: z.string().trim().max(100).optional(),
  view: z.enum(["all", "today", "overdue", "scheduled"]).optional(),
});

export const createNoteSchema = z.object({
  title: z.string().trim().min(1, "Note title is required").max(200),
  content: z.string().trim().min(1, "Note content is required").max(20000),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
});

export const aiProviderValues = ["groq", "openrouter", "gemini"] as const;
export type AiProviderMode = (typeof aiProviderValues)[number];

export const aiChatRequestSchema = z.object({
  message: z.string().trim().min(1, "Message is required").max(4000),
  mode: z.enum(aiProviderValues).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      })
    )
    .max(20)
    .optional(),
});

export const signInFormSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const signUpFormSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type ArrangeTasksInput = z.infer<typeof arrangeTasksSchema>;
export type CreateNoteInput = z.infer<typeof createNoteSchema>;
export type AiChatRequest = z.infer<typeof aiChatRequestSchema>;
