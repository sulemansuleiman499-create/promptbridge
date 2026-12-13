import { describe, expect, it, vi } from "vitest";
import {
  InvalidPromptError,
  createAIClient,
  createMockProvider,
  createOpenAICompatibleProvider,
  type GenerateOptions,
  type ProviderAdapter,
} from "../src/index.js";

describe("structured message support", () => {
  it("generates from structured messages and derives a reply from the last user turn", async () => {
    const ai = createAIClient({ provider: createMockProvider() });

    const response = await ai.generate({
      messages: [
        { role: "system", content: "You are terse." },
        { role: "user", content: "Hello" },
        { role: "assistant", content: "Hi!" },
        { role: "user", content: "Explain blockchain." },
      ],
    });

    expect(response.text).toBe("Mock response for: Explain blockchain.");
    expect(response.provider).toBe("mock");
  });

  it("continues to support backwards-compatible prompt generation", async () => {
    const ai = createAIClient({ provider: createMockProvider() });

    const response = await ai.generate({ prompt: "Explain blockchain." });

    expect(response.text).toBe("Mock response for: Explain blockchain.");
  });

  it("applies client-level defaults to structured messages", async () => {
    const captured: GenerateOptions[] = [];
    const spy: ProviderAdapter = {
      name: "spy",
      async generate(options) {
        captured.push(options);
        return { text: "ok", provider: "spy", model: "spy-1" };
      },
    };
    const ai = createAIClient({
      provider: spy,
      defaultSystemPrompt: "Be concise.",
      defaultTemperature: 0.3,
      defaultMaxTokens: 64,
    });

    await ai.generate({
      messages: [{ role: "user", content: "Hello" }],
    });

    expect(captured[0]).toEqual({
      messages: [{ role: "user", content: "Hello" }],
      systemPrompt: "Be concise.",
      temperature: 0.3,
      maxTokens: 64,
    });
  });

  it("rejects invalid message roles", async () => {
    const ai = createAIClient({ provider: createMockProvider() });

    await expect(
      ai.generate({
        messages: [{ role: "tool", content: "x" }] as never,
      }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({
        messages: [{ role: 12, content: "x" }] as never,
      }),
    ).rejects.toThrow(InvalidPromptError);
  });

  it("rejects empty or non-string message content", async () => {
    const ai = createAIClient({ provider: createMockProvider() });

    await expect(
      ai.generate({ messages: [{ role: "user", content: "" }] }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ messages: [{ role: "user", content: "   " }] }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({
        messages: [{ role: "user", content: 42 }] as never,
      }),
    ).rejects.toThrow(InvalidPromptError);
  });

  it("rejects invalid message arrays", async () => {
    const ai = createAIClient({ provider: createMockProvider() });

    await expect(ai.generate({ messages: [] })).rejects.toThrow(
      InvalidPromptError,
    );
    await expect(
      ai.generate({ messages: null } as never),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ messages: "hello" } as never),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ messages: [null] } as never),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ messages: [{ role: "user" }] } as never),
    ).rejects.toThrow(InvalidPromptError);
  });

  it("requires exactly one of prompt or messages", async () => {
    const ai = createAIClient({ provider: createMockProvider() });

    await expect(
      ai.generate({
        prompt: "Hello",
        messages: [{ role: "user", content: "Hello" }],
      } as never),
    ).rejects.toThrow(InvalidPromptError);

    await expect(ai.generate({} as never)).rejects.toThrow(InvalidPromptError);
  });

  it("sends structured messages to an OpenAI-compatible provider verbatim", async () => {
    const apiKey = "sk-test-secret-value-123456";
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          model: "gpt-4o-mini",
          choices: [{ message: { role: "assistant", content: "Sure." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const provider = createOpenAICompatibleProvider({
      apiKey,
      model: "gpt-4o-mini",
      fetch: fetchMock,
    });

    await provider.generate({
      messages: [
        { role: "user", content: "Hi" },
        { role: "assistant", content: "Hello" },
        { role: "user", content: "More" },
      ],
      systemPrompt: "Be nice.",
      temperature: 0.5,
    });

    const [, init] = fetchMock.mock.calls[0]!;
    const body = JSON.parse(String(init?.body));
    expect(body.messages).toEqual([
      { role: "system", content: "Be nice." },
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
      { role: "user", content: "More" },
    ]);
    expect(body.temperature).toBe(0.5);
    expect(body.model).toBe("gpt-4o-mini");
  });

  it("includes structured conversation history in mock token usage", async () => {
    const ai = createAIClient({ provider: createMockProvider() });

    const response = await ai.generate({
      messages: [
        { role: "user", content: "one two" },
        { role: "assistant", content: "three" },
      ],
    });

    expect(response.usage).toEqual({
      promptTokens: 3,
      completionTokens: 5,
      totalTokens: 8,
    });
  });
});
