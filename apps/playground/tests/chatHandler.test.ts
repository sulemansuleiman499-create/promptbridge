import { describe, expect, it } from "vitest";
import {
  InvalidConfigurationError,
  InvalidPromptError,
  ProviderRequestError,
  ProviderResponseError,
  type AIClient,
  type GenerateOptions,
  type GenerateResponse,
} from "promptbridge";
import {
  MAX_BODY_CHARS,
  MAX_MESSAGE_CHARS,
  MAX_MESSAGES,
  createChatHandler,
  parseChatRequest,
} from "../app/lib/chatServer";

function jsonRequest(body: unknown): Request {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function rawRequest(body: string): Request {
  return new Request("http://localhost/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
}

function userMessage(content = "Hello"): { role: string; content: string } {
  return { role: "user", content };
}

function fakeClient(
  impl: (options: GenerateOptions) => Promise<GenerateResponse>,
): AIClient {
  return { provider: "test", generate: impl };
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

describe("parseChatRequest", () => {
  it("parses a valid request with optional fields", () => {
    const parsed = parseChatRequest(
      JSON.stringify({
        provider: "mock",
        messages: [userMessage()],
        systemPrompt: "Be concise.",
        temperature: 0.4,
        maxTokens: 128,
      }),
    );

    expect(parsed).toEqual({
      provider: "mock",
      messages: [{ role: "user", content: "Hello" }],
      systemPrompt: "Be concise.",
      temperature: 0.4,
      maxTokens: 128,
    });
  });

  it("accepts system, user, and assistant roles", () => {
    const parsed = parseChatRequest(
      JSON.stringify({
        provider: "mock",
        messages: [
          { role: "system", content: "sys" },
          { role: "user", content: "hi" },
          { role: "assistant", content: "hello" },
        ],
      }),
    );

    expect(parsed.messages).toHaveLength(3);
  });

  it("rejects malformed JSON", () => {
    expect(() => parseChatRequest("{ not json")).toThrow(InvalidPromptError);
  });

  it("rejects empty bodies", () => {
    expect(() => parseChatRequest("   ")).toThrow(InvalidPromptError);
  });

  it("rejects non-object bodies", () => {
    expect(() => parseChatRequest("[]")).toThrow(InvalidPromptError);
    expect(() => parseChatRequest("null")).toThrow(InvalidPromptError);
  });

  it("rejects unknown providers", () => {
    expect(() =>
      parseChatRequest(
        JSON.stringify({ provider: "gemini", messages: [userMessage()] }),
      ),
    ).toThrow(InvalidPromptError);
  });

  it("rejects missing, empty, or non-array messages", () => {
    expect(() =>
      parseChatRequest(JSON.stringify({ provider: "mock" })),
    ).toThrow(InvalidPromptError);
    expect(() =>
      parseChatRequest(JSON.stringify({ provider: "mock", messages: [] })),
    ).toThrow(InvalidPromptError);
    expect(() =>
      parseChatRequest(JSON.stringify({ provider: "mock", messages: "hi" })),
    ).toThrow(InvalidPromptError);
    expect(() =>
      parseChatRequest(
        JSON.stringify({ provider: "mock", messages: [{ role: "user" }] }),
      ),
    ).toThrow(InvalidPromptError);
  });

  it("rejects invalid roles and empty content", () => {
    expect(() =>
      parseChatRequest(
        JSON.stringify({
          provider: "mock",
          messages: [{ role: "tool", content: "hi" }],
        }),
      ),
    ).toThrow(InvalidPromptError);
    expect(() =>
      parseChatRequest(
        JSON.stringify({
          provider: "mock",
          messages: [{ role: "user", content: "   " }],
        }),
      ),
    ).toThrow(InvalidPromptError);
    expect(() =>
      parseChatRequest(
        JSON.stringify({
          provider: "mock",
          messages: [{ role: "user", content: 42 }],
        }),
      ),
    ).toThrow(InvalidPromptError);
  });

  it("enforces message count and size limits", () => {
    const tooMany = Array.from({ length: MAX_MESSAGES + 1 }, (_, index) =>
      userMessage(`message ${index}`),
    );
    expect(() =>
      parseChatRequest(
        JSON.stringify({ provider: "mock", messages: tooMany }),
      ),
    ).toThrow(InvalidPromptError);

    expect(() =>
      parseChatRequest(
        JSON.stringify({
          provider: "mock",
          messages: [userMessage("x".repeat(MAX_MESSAGE_CHARS + 1))],
        }),
      ),
    ).toThrow(InvalidPromptError);
    expect(() => parseChatRequest("x".repeat(MAX_BODY_CHARS + 1))).toThrow(
      InvalidPromptError,
    );
  });

  it("validates optional systemPrompt, temperature, and maxTokens", () => {
    expect(() =>
      parseChatRequest(
        JSON.stringify({
          provider: "mock",
          messages: [userMessage()],
          systemPrompt: "   ",
        }),
      ),
    ).toThrow(InvalidPromptError);
    expect(() =>
      parseChatRequest(
        JSON.stringify({
          provider: "mock",
          messages: [userMessage()],
          temperature: 3,
        }),
      ),
    ).toThrow(InvalidPromptError);
    expect(() =>
      parseChatRequest(
        JSON.stringify({
          provider: "mock",
          messages: [userMessage()],
          maxTokens: 0,
        }),
      ),
    ).toThrow(InvalidPromptError);
  });
});

describe("createChatHandler", () => {
  it("rejects oversized bodies without buffering the whole stream", async () => {
    const encoder = new TextEncoder();
    let cancelled = false;

    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(encoder.encode("x".repeat(MAX_BODY_CHARS + 1)));
      },
      cancel() {
        cancelled = true;
      },
    });

    const request = {
      headers: new Headers({ "Content-Type": "application/json" }),
      body,
    } as unknown as Request;

    const handler = createChatHandler(() => {
      throw new Error("provider must not be resolved for oversized bodies");
    });

    const response = await handler(request);

    expect(response.status).toBe(400);
    expect(await readJson(response)).toMatchObject({ code: "INVALID_REQUEST" });
    expect(cancelled).toBe(true);
  });

  it("returns normalized JSON and forwards options to the client", async () => {
    const captured: GenerateOptions[] = [];
    const handler = createChatHandler(() =>
      fakeClient(async (options) => {
        captured.push(options);
        return { text: "hi there", provider: "mock", model: "mock-model" };
      }),
    );

    const response = await handler(
      jsonRequest({
        provider: "mock",
        messages: [userMessage("Hi")],
        systemPrompt: "Be brief.",
        temperature: 0.4,
        maxTokens: 128,
      }),
    );

    expect(response.status).toBe(200);
    expect(await readJson(response)).toEqual({
      text: "hi there",
      provider: "mock",
      model: "mock-model",
    });
    expect(captured[0]).toEqual({
      messages: [{ role: "user", content: "Hi" }],
      systemPrompt: "Be brief.",
      temperature: 0.4,
      maxTokens: 128,
    });
  });

  it("serves the mock provider without credentials or network access", async () => {
    const handler = createChatHandler();
    const response = await handler(
      jsonRequest({
        provider: "mock",
        messages: [userMessage("Explain adapters")],
      }),
    );

    expect(response.status).toBe(200);
    const body = await readJson(response);
    expect(body.provider).toBe("mock");
    expect(String(body.text)).toContain("Explain adapters");
  });

  it("returns 400 with a consistent error shape for malformed input", async () => {
    const handler = createChatHandler();

    const malformed = await handler(rawRequest("{ nope"));
    expect(malformed.status).toBe(400);
    expect(await readJson(malformed)).toMatchObject({ code: "INVALID_REQUEST" });

    const badRole = await handler(
      jsonRequest({
        provider: "mock",
        messages: [{ role: "tool", content: "hi" }],
      }),
    );
    expect(badRole.status).toBe(400);
    expect(await readJson(badRole)).toMatchObject({ code: "INVALID_REQUEST" });

    const badProvider = await handler(
      jsonRequest({ provider: "other", messages: [userMessage()] }),
    );
    expect(badProvider.status).toBe(400);
    expect(await readJson(badProvider)).toMatchObject({
      code: "INVALID_REQUEST",
    });
  });

  it("returns 503 when the OpenAI-compatible provider is not configured", async () => {
    const handler = createChatHandler(() => {
      throw new InvalidConfigurationError(
        "OPENAI_API_KEY is not configured on the server.",
      );
    });

    const response = await handler(
      jsonRequest({
        provider: "openai",
        messages: [userMessage()],
      }),
    );

    expect(response.status).toBe(503);
    const body = await readJson(response);
    expect(body.code).toBe("PROVIDER_NOT_CONFIGURED");
    expect(String(body.error)).toContain("OPENAI_API_KEY");
  });

  it("uses the real default resolver and fails safely without OPENAI_API_KEY", async () => {
    const previous = process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    try {
      const handler = createChatHandler();
      const response = await handler(
        jsonRequest({
          provider: "openai",
          messages: [userMessage()],
        }),
      );

      expect(response.status).toBe(503);
      const body = await readJson(response);
      expect(body.code).toBe("PROVIDER_NOT_CONFIGURED");
      expect(JSON.stringify(body)).not.toContain("sk-");
    } finally {
      if (previous === undefined) {
        delete process.env.OPENAI_API_KEY;
      } else {
        process.env.OPENAI_API_KEY = previous;
      }
    }
  });

  it("maps authentication failures without leaking upstream details", async () => {
    const handler = createChatHandler(() =>
      fakeClient(async () => {
        throw new ProviderRequestError(
          "Invalid API key sk-verysecret and raw upstream detail",
          { provider: "openai", statusCode: 401 },
        );
      }),
    );

    const response = await handler(
      jsonRequest({ provider: "openai", messages: [userMessage()] }),
    );

    expect(response.status).toBe(502);
    const body = await readJson(response);
    expect(body.code).toBe("PROVIDER_AUTH_FAILED");
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain("sk-verysecret");
    expect(serialized).not.toContain("raw upstream detail");
  });

  it("maps provider request errors without leaking upstream details", async () => {
    const handler = createChatHandler(() =>
      fakeClient(async () => {
        throw new ProviderRequestError(
          "Upstream exploded: sk-verysecret",
          { provider: "openai" },
        );
      }),
    );

    const response = await handler(
      jsonRequest({ provider: "openai", messages: [userMessage()] }),
    );

    expect(response.status).toBe(502);
    const body = await readJson(response);
    expect(body.code).toBe("PROVIDER_ERROR");
    expect(JSON.stringify(body)).not.toContain("sk-verysecret");
  });

  it("maps malformed provider responses to a safe 502", async () => {
    const handler = createChatHandler(() =>
      fakeClient(async () => {
        throw new ProviderResponseError("Unexpected shape", {
          provider: "openai",
        });
      }),
    );

    const response = await handler(
      jsonRequest({ provider: "openai", messages: [userMessage()] }),
    );

    expect(response.status).toBe(502);
    expect(await readJson(response)).toMatchObject({ code: "PROVIDER_ERROR" });
  });

  it("maps unexpected failures to a generic 500", async () => {
    const handler = createChatHandler(() =>
      fakeClient(async () => {
        throw new Error("boom sk-verysecret");
      }),
    );

    const response = await handler(
      jsonRequest({ provider: "mock", messages: [userMessage()] }),
    );

    expect(response.status).toBe(500);
    const body = await readJson(response);
    expect(body.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(body)).not.toContain("sk-verysecret");
  });
});
