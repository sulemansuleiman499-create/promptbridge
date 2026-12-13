import { describe, expect, it, vi } from "vitest";
import {
  InvalidConfigurationError,
  InvalidPromptError,
  ProviderRequestError,
  ProviderResponseError,
  createAIClient,
  createMockProvider,
  type GenerateOptions,
  type ProviderAdapter,
} from "../src/index.js";

describe("createAIClient", () => {
  it("creates a client with a valid provider and generates a response", async () => {
    const provider = createMockProvider({ model: "test-mock-1" });
    const ai = createAIClient({ provider });

    expect(ai.provider).toBe("mock");

    const response = await ai.generate({
      prompt: "Explain TypeScript in one sentence.",
    });

    expect(response).toEqual({
      text: "Mock response for: Explain TypeScript in one sentence.",
      provider: "mock",
      model: "test-mock-1",
      usage: {
        promptTokens: 5,
        completionTokens: 8,
        totalTokens: 13,
      },
    });
  });

  it("applies default client options and allows per-call overrides", async () => {
    const capturedOptions: GenerateOptions[] = [];
    const spyProvider: ProviderAdapter = {
      name: "spy",
      async generate(options) {
        capturedOptions.push(options);
        return {
          text: "ok",
          provider: "spy",
          model: "spy-1",
        };
      },
    };

    const ai = createAIClient({
      provider: spyProvider,
      defaultSystemPrompt: "Be concise.",
      defaultTemperature: 0.2,
      defaultMaxTokens: 150,
    });

    await ai.generate({ prompt: "First call" });
    await ai.generate({
      prompt: "Second call",
      systemPrompt: "Be thorough.",
      temperature: 0.9,
      maxTokens: 500,
    });

    expect(capturedOptions[0]).toEqual({
      prompt: "First call",
      systemPrompt: "Be concise.",
      temperature: 0.2,
      maxTokens: 150,
    });
    expect(capturedOptions[1]).toEqual({
      prompt: "Second call",
      systemPrompt: "Be thorough.",
      temperature: 0.9,
      maxTokens: 500,
    });
  });

  it("throws InvalidConfigurationError for invalid client configuration", () => {
    expect(() => createAIClient(null as never)).toThrow(InvalidConfigurationError);
    expect(() => createAIClient({} as never)).toThrow(InvalidConfigurationError);
    expect(() =>
      createAIClient({
        provider: { name: "", generate: vi.fn() },
      }),
    ).toThrow(InvalidConfigurationError);

    const provider = createMockProvider();
    expect(() =>
      createAIClient({ provider, defaultSystemPrompt: "   " }),
    ).toThrow(InvalidConfigurationError);
    expect(() =>
      createAIClient({ provider, defaultTemperature: 2.5 }),
    ).toThrow(InvalidConfigurationError);
    expect(() =>
      createAIClient({ provider, defaultMaxTokens: 0 }),
    ).toThrow(InvalidConfigurationError);
  });

  it("validates prompt input and options before calling the provider", async () => {
    const generateSpy = vi.fn();
    const ai = createAIClient({
      provider: {
        name: "spy",
        generate: generateSpy,
      },
    });

    await expect(ai.generate(null as never)).rejects.toThrow(InvalidPromptError);
    await expect(ai.generate({ prompt: "" })).rejects.toThrow(InvalidPromptError);
    await expect(ai.generate({ prompt: "   \n\t  " })).rejects.toThrow(
      InvalidPromptError,
    );
    await expect(
      ai.generate({ prompt: 123 as never }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ prompt: "hello", systemPrompt: "  " }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ prompt: "hello", temperature: -0.1 }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ prompt: "hello", temperature: Number.NaN }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ prompt: "hello", maxTokens: 10.5 }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ prompt: "hello", maxTokens: -5 }),
    ).rejects.toThrow(InvalidPromptError);
    await expect(
      ai.generate({ prompt: "hello", signal: {} as never }),
    ).rejects.toThrow(InvalidPromptError);

    expect(generateSpy).not.toHaveBeenCalled();
  });

  it("propagates PromptBridgeError instances and wraps unexpected provider errors", async () => {
    const knownError = new ProviderRequestError("Rate limit exceeded", {
      provider: "custom",
      statusCode: 429,
    });
    const failingClient = createAIClient({
      provider: {
        name: "custom",
        async generate() {
          throw knownError;
        },
      },
    });

    await expect(failingClient.generate({ prompt: "hi" })).rejects.toBe(knownError);

    const unexpectedErrorClient = createAIClient({
      provider: {
        name: "custom",
        async generate() {
          throw new Error("Connection failed using Bearer sk-secret1234567890");
        },
      },
    });

    await expect(
      unexpectedErrorClient.generate({ prompt: "hi" }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(ProviderRequestError);
      const err = error as ProviderRequestError;
      expect(err.provider).toBe("custom");
      expect(err.message).not.toContain("sk-secret1234567890");
      expect(err.message).toContain("[REDACTED]");
      return true;
    });
  });

  it("throws ProviderResponseError if a custom provider returns an invalid response shape", async () => {
    const badTextClient = createAIClient({
      provider: {
        name: "broken",
        async generate() {
          return { text: null, provider: "broken", model: "m1" } as never;
        },
      },
    });

    await expect(badTextClient.generate({ prompt: "hi" })).rejects.toThrow(
      ProviderResponseError,
    );

    const badModelClient = createAIClient({
      provider: {
        name: "broken",
        async generate() {
          return { text: "hello", provider: "broken", model: "" };
        },
      },
    });

    await expect(badModelClient.generate({ prompt: "hi" })).rejects.toThrow(
      ProviderResponseError,
    );
  });
});
