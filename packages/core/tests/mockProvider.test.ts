import { describe, expect, it } from "vitest";
import {
  InvalidConfigurationError,
  InvalidPromptError,
  ProviderRequestError,
  ProviderResponseError,
  createMockProvider,
} from "../src/index.js";

describe("createMockProvider", () => {
  it("returns deterministic responses without credentials or network access", async () => {
    const provider = createMockProvider();
    expect(provider.name).toBe("mock");

    const first = await provider.generate({ prompt: "  Hello world  " });
    const second = await provider.generate({ prompt: "Hello world" });

    expect(first).toEqual(second);
    expect(first.text).toBe("Mock response for: Hello world");
    expect(first.provider).toBe("mock");
    expect(first.model).toBe("mock-model");
    expect(first.usage).toEqual({
      promptTokens: 2,
      completionTokens: 5,
      totalTokens: 7,
    });
  });

  it("supports custom model, static text, and formatter function", async () => {
    const staticProvider = createMockProvider({
      model: "mock-v2",
      responseText: "Fixed output",
    });

    const staticResult = await staticProvider.generate({ prompt: "ignored" });
    expect(staticResult.text).toBe("Fixed output");
    expect(staticResult.model).toBe("mock-v2");

    const dynamicProvider = createMockProvider({
      responseText: (opts) => `[${opts.systemPrompt ?? "none"}] ${opts.prompt}`,
    });

    const dynamicResult = await dynamicProvider.generate({
      prompt: "question",
      systemPrompt: "sys",
    });
    expect(dynamicResult.text).toBe("[sys] question");
  });

  it("validates configuration options", () => {
    expect(() => createMockProvider(null as never)).toThrow(
      InvalidConfigurationError,
    );
    expect(() => createMockProvider({ model: "   " })).toThrow(
      InvalidConfigurationError,
    );
    expect(() => createMockProvider({ delayMs: -1 })).toThrow(
      InvalidConfigurationError,
    );
    expect(() => createMockProvider({ responseText: 42 as never })).toThrow(
      InvalidConfigurationError,
    );
    expect(() =>
      createMockProvider({ simulateError: "fail" as never }),
    ).toThrow(InvalidConfigurationError);
  });

  it("validates direct generate() calls and handles formatter errors", async () => {
    const provider = createMockProvider();
    await expect(provider.generate({ prompt: "" })).rejects.toThrow(
      InvalidPromptError,
    );

    const badFormatter = createMockProvider({
      responseText: (() => 123) as never,
    });
    await expect(badFormatter.generate({ prompt: "hi" })).rejects.toThrow(
      ProviderResponseError,
    );
  });

  it("simulates configured errors and supports AbortSignal cancellation", async () => {
    const errorProvider = createMockProvider({
      simulateError: new Error("Simulated outage"),
    });

    await expect(errorProvider.generate({ prompt: "hi" })).rejects.toThrow(
      ProviderRequestError,
    );

    const controller = new AbortController();
    const slowProvider = createMockProvider({ delayMs: 200 });
    const promise = slowProvider.generate({
      prompt: "hi",
      signal: controller.signal,
    });
    controller.abort();

    await expect(promise).rejects.toThrow(ProviderRequestError);
  });
});
