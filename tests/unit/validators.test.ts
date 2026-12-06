import { describe, expect, it } from "vitest";
import {
  aiChatRequestSchema,
  arrangeTasksSchema,
  createNoteSchema,
  createTaskSchema,
  signInFormSchema,
  signUpFormSchema,
  updateTaskSchema,
} from "@/lib/validators";

describe("Zod validation schemas", () => {
  it("validates and applies defaults in createTaskSchema", () => {
    const parsed = createTaskSchema.parse({
      title: "  Ship Muaz AI OS  ",
      dueDate: "2026-12-10T10:00:00Z",
    });

    expect(parsed.title).toBe("Ship Muaz AI OS");
    expect(parsed.priority).toBe("medium");
    expect(parsed.status).toBe("todo");
    expect(parsed.dueDate).toBeInstanceOf(Date);
  });

  it("rejects empty title and invalid priority in createTaskSchema", () => {
    expect(() => createTaskSchema.parse({ title: "   " })).toThrow();
    expect(() =>
      createTaskSchema.parse({ title: "Test", priority: "critical" })
    ).toThrow();
  });

  it("allows partial updates and clearing dueDate in updateTaskSchema", () => {
    const parsed = updateTaskSchema.parse({
      status: "completed",
      dueDate: "",
    });

    expect(parsed.status).toBe("completed");
    expect(parsed.dueDate).toBeNull();
    expect(parsed.title).toBeUndefined();
  });

  it("validates arrangeTasksSchema strategies", () => {
    expect(arrangeTasksSchema.parse({}).strategy).toBe("priority");
    expect(
      arrangeTasksSchema.parse({
        strategy: "manual",
        orderedIds: ["t1", "t2"],
      })
    ).toEqual({
      strategy: "manual",
      orderedIds: ["t1", "t2"],
    });
  });

  it("validates createNoteSchema", () => {
    const note = createNoteSchema.parse({
      title: "Architecture",
      content: "Using Next.js 16 + Hono + Drizzle",
      tags: ["mcp", "ai"],
    });
    expect(note.tags).toEqual(["mcp", "ai"]);
  });

  it("validates aiChatRequestSchema modes", () => {
    expect(
      aiChatRequestSchema.parse({
        message: "Arrange my tasks by priority",
        mode: "groq",
      }).mode
    ).toBe("groq");
    expect(
      aiChatRequestSchema.parse({
        message: "Arrange my tasks by priority",
        mode: "openrouter",
      }).mode
    ).toBe("openrouter");
    expect(
      aiChatRequestSchema.parse({
        message: "Arrange my tasks by priority",
        mode: "gemini",
      }).mode
    ).toBe("gemini");
    expect(
      aiChatRequestSchema.parse({
        message: "Use server default provider",
      }).mode
    ).toBeUndefined();
    expect(() => aiChatRequestSchema.parse({ message: "" })).toThrow();
  });

  it("validates auth forms", () => {
    expect(
      signInFormSchema.safeParse({
        email: "muaz@example.com",
        password: "password123",
      }).success
    ).toBe(true);

    expect(
      signUpFormSchema.safeParse({
        name: "M",
        email: "bad-email",
        password: "short",
      }).success
    ).toBe(false);
  });
});
