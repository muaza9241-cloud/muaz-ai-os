import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearGroqModelsCache,
  fetchAvailableGroqChatModels,
  getDefaultAiProvider,
  isGroqModelNotFoundError,
  selectGroqChatModels,
} from "@/lib/ai-agent";

describe("Groq provider selection and dynamic model discovery", () => {
  const originalGroqKey = process.env.GROQ_API_KEY;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    clearGroqModelsCache();
    globalThis.fetch = originalFetch;
    if (originalGroqKey === undefined) {
      delete process.env.GROQ_API_KEY;
    } else {
      process.env.GROQ_API_KEY = originalGroqKey;
    }
  });

  it("defaults to groq when GROQ_API_KEY is present", () => {
    process.env.GROQ_API_KEY = "gsk_test_key";
    expect(getDefaultAiProvider()).toBe("groq");
  });

  it("falls back to openrouter when GROQ_API_KEY is absent", () => {
    delete process.env.GROQ_API_KEY;
    expect(getDefaultAiProvider()).toBe("openrouter");
  });

  it("filters out whisper, guard, and tts models and prefers tool-capable chat models", () => {
    const selected = selectGroqChatModels([
      { id: "whisper-large-v3-turbo", active: true },
      { id: "meta-llama/llama-guard-4-12b", active: true },
      { id: "playai-tts", active: true },
      { id: "canopylabs/orpheus-v1-english", active: true },
      { id: "llama-3.1-8b-instant", active: true },
      { id: "qwen/qwen3-32b", active: true },
      { id: "openai/gpt-oss-120b", active: true },
      { id: "retired-model", active: false },
    ]);

    expect(selected).toEqual([
      "openai/gpt-oss-120b",
      "qwen/qwen3-32b",
      "llama-3.1-8b-instant",
    ]);
  });

  it("fetches available chat models from Groq /openai/v1/models", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            { id: "whisper-large-v3", active: true },
            { id: "openai/gpt-oss-20b", active: true },
            { id: "llama-3.1-8b-instant", active: true },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const models = await fetchAvailableGroqChatModels("gsk_test", true);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://api.groq.com/openai/v1/models",
      expect.objectContaining({
        method: "GET",
        headers: { Authorization: "Bearer gsk_test" },
      })
    );
    expect(models).toEqual(["openai/gpt-oss-20b", "llama-3.1-8b-instant"]);
  });

  it("detects model_not_found errors for automatic fallback", () => {
    expect(
      isGroqModelNotFoundError({
        message: "The model `llama-3.3-70b-versatile` does not exist",
        responseBody: '{"error":{"code":"model_not_found"}}',
      })
    ).toBe(true);
    expect(isGroqModelNotFoundError(new Error("Rate limit exceeded"))).toBe(
      false
    );
  });
});
