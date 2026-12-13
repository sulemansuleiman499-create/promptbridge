import { describe, expect, it, vi } from "vitest";
import {
  InvalidConfigurationError,
  ProviderRequestError,
  ProviderResponseError,
  createAIClient,
  createOpenAICompatibleProvider,
} from "../src/index.js";

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createOpenAICompatibleProvider", () => {
  const TEST_API_KEY = "sk-test-super-secret-key-123456";

  it("validates required and optional configuration without exposing secrets", () => {
    expect(() => createOpenAICompatibleProvider(null as never)).toThrow(
      InvalidConfigurationError,
    );
    expect(() =>
      createOpenAICompatibleProvider({ apiKey: "", model: "gpt-4o-mini" }),
    ).toThrow(InvalidConfigurationError);
    expect(() =>
      createOpenAICompatibleProvider({ apiKey: "   ", model: "gpt-4o-mini" }),
    ).toThrow(InvalidConfigurationError);
    expect(() =>
      createOpenAICompatibleProvider({ apiKey: TEST_API_KEY, model: "" }),
    ).toThrow(InvalidConfigurationError);
    expect(() =>
      createOpenAICompatibleProvider({
        apiKey: TEST_API_KEY,
        model: "gpt-4o-mini",
        baseUrl: "not-a-url",
      }),
    ).toThrow(InvalidConfigurationError);
    expect(() =>
      createOpenAICompatibleProvider({
        apiKey: TEST_API_KEY,
        model: "gpt-4o-mini",
        baseUrl: "ftp://example.com/v1",
      }),
    ).toThrow(InvalidConfigurationError);
    expect(() =>
      createOpenAICompatibleProvider({
        apiKey: TEST_API_KEY,
        model: "gpt-4o-mini",
        timeoutMs: 0,
      }),
    ).toThrow(InvalidConfigurationError);
    expect(() =>
      createOpenAICompatibleProvider({
        apiKey: TEST_API_KEY,
        model: "gpt-4o-mini",
        headers: { "X-Num": 123 as never },
      }),
    ).toThrow(InvalidConfigurationError);
  });

  it("constructs the OpenAI-compatible chat completions request properly", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      createJsonResponse({
        id: "chatcmpl-1",
        model: "gpt-4o-mini-2024-07-18",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: "Blockchains are append-only distributed ledgers.",
            },
          },
        ],
        usage: {
          prompt_tokens: 12,
          completion_tokens: 9,
          total_tokens: 21,
        },
      }),
    );

    const provider = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "gpt-4o-mini",
      baseUrl: "https://api.example.com/v1///",
      headers: {
        "X-Custom-Header": "custom-value",
        Authorization: "Bearer should-be-overridden",
      },
      fetch: fetchMock,
    });

    const ai = createAIClient({ provider });
    const result = await ai.generate({
      prompt: "Explain blockchain.",
      systemPrompt: "Keep it brief.",
      temperature: 0.3,
      maxTokens: 100,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.example.com/v1/chat/completions");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      "Content-Type": "application/json",
      "X-Custom-Header": "custom-value",
      Authorization: `Bearer ${TEST_API_KEY}`,
    });

    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody).toEqual({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "Keep it brief." },
        { role: "user", content: "Explain blockchain." },
      ],
      temperature: 0.3,
      max_tokens: 100,
    });

    expect(result).toEqual({
      text: "Blockchains are append-only distributed ledgers.",
      provider: "openai-compatible",
      model: "gpt-4o-mini-2024-07-18",
      usage: {
        promptTokens: 12,
        completionTokens: 9,
        totalTokens: 21,
      },
    });
  });

  it("handles providers that omit optional model or usage metadata", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      createJsonResponse({
        choices: [
          {
            message: {
              content: "Partial metadata response",
            },
          },
        ],
      }),
    );

    const provider = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "custom-local-model",
      providerName: "local-llm",
      fetch: fetchMock,
    });

    const result = await provider.generate({ prompt: "Hello" });

    expect(result).toEqual({
      text: "Partial metadata response",
      provider: "local-llm",
      model: "custom-local-model",
    });
    expect("usage" in result).toBe(false);
  });

  it("handles HTTP error responses and redacts the API key", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      createJsonResponse(
        {
          error: {
            message: `Invalid API key provided: ${TEST_API_KEY} (Authorization: Bearer ${TEST_API_KEY})`,
          },
        },
        401,
      ),
    );

    const provider = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "gpt-4o-mini",
      fetch: fetchMock,
    });

    await expect(provider.generate({ prompt: "Hello" })).rejects.toSatisfy(
      (error: unknown) => {
        expect(error).toBeInstanceOf(ProviderRequestError);
        const err = error as ProviderRequestError;
        expect(err.code).toBe("PROVIDER_REQUEST_FAILED");
        expect(err.statusCode).toBe(401);
        expect(err.provider).toBe("openai-compatible");
        expect(err.message).toContain("401");
        expect(err.message).toContain("[REDACTED]");
        expect(err.message).not.toContain(TEST_API_KEY);
        return true;
      },
    );
  });

  it("redacts API keys leaked inside network error messages and handles timeouts", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValue(
        new Error(`Request to proxy failed with header Authorization: Bearer ${TEST_API_KEY}`),
      );

    const provider = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "gpt-4o-mini",
      fetch: fetchMock,
    });

    await expect(provider.generate({ prompt: "Hello" })).rejects.toSatisfy(
      (error: unknown) => {
        expect(error).toBeInstanceOf(ProviderRequestError);
        const err = error as ProviderRequestError;
        expect(err.message).not.toContain(TEST_API_KEY);
        expect(err.message).toContain("[REDACTED]");
        return true;
      },
    );

    const slowFetch = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("Aborted"));
          });
        }),
    );

    const timeoutProvider = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "gpt-4o-mini",
      timeoutMs: 15,
      fetch: slowFetch,
    });

    await expect(timeoutProvider.generate({ prompt: "Hello" })).rejects.toSatisfy(
      (error: unknown) => {
        expect(error).toBeInstanceOf(ProviderRequestError);
        expect((error as ProviderRequestError).message).toContain("timed out");
        expect((error as ProviderRequestError).message).not.toContain(TEST_API_KEY);
        return true;
      },
    );
  });

  it("keeps the timeout active while reading the response body", async () => {
    const hangingBodyFetch = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            init?.signal?.addEventListener(
              "abort",
              () => {
                controller.error(new Error("aborted"));
              },
              { once: true },
            );
          },
        });

        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      },
    );

    const provider = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "gpt-4o-mini",
      timeoutMs: 15,
      fetch: hangingBodyFetch,
    });

    await expect(provider.generate({ prompt: "Hello" })).rejects.toSatisfy(
      (error: unknown) => {
        expect(error).toBeInstanceOf(ProviderRequestError);
        expect((error as ProviderRequestError).message).toContain("timed out");
        expect((error as ProviderRequestError).message).not.toContain(
          TEST_API_KEY,
        );
        return true;
      },
    );
  });

  it("throws ProviderResponseError on malformed or invalid JSON responses", async () => {
    const invalidJsonFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("<html>bad gateway</html>", { status: 200 }),
    );
    const provider1 = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "gpt-4o-mini",
      fetch: invalidJsonFetch,
    });
    await expect(provider1.generate({ prompt: "Hello" })).rejects.toThrow(
      ProviderResponseError,
    );

    const emptyChoicesFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(createJsonResponse({ choices: [] }));
    const provider2 = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "gpt-4o-mini",
      fetch: emptyChoicesFetch,
    });
    await expect(provider2.generate({ prompt: "Hello" })).rejects.toThrow(
      ProviderResponseError,
    );

    const missingContentFetch = vi.fn<typeof fetch>().mockResolvedValue(
      createJsonResponse({
        choices: [{ message: { role: "assistant", content: null } }],
      }),
    );
    const provider3 = createOpenAICompatibleProvider({
      apiKey: TEST_API_KEY,
      model: "gpt-4o-mini",
      fetch: missingContentFetch,
    });
    await expect(provider3.generate({ prompt: "Hello" })).rejects.toThrow(
      ProviderResponseError,
    );
  });
});
