import {
  InvalidConfigurationError,
  InvalidPromptError,
  PromptBridgeError,
  ProviderRequestError,
  createAIClient,
  createMockProvider,
  createOpenAICompatibleProvider,
  type AIClient,
  type AIMessage,
  type AIMessageRole,
} from "promptbridge";
import {
  isPlaygroundProvider,
  type PlaygroundProvider,
} from "./providers";

export const MAX_BODY_CHARS = 64_000;
export const MAX_MESSAGES = 30;
export const MAX_MESSAGE_CHARS = 4_000;
export const MAX_TOTAL_MESSAGE_CHARS = 24_000;
export const MAX_SYSTEM_PROMPT_CHARS = 4_000;
export const MAX_TOKENS_LIMIT = 2_048;

const VALID_ROLES: ReadonlySet<AIMessageRole> = new Set([
  "system",
  "user",
  "assistant",
]);

export interface ChatRequest {
  provider: PlaygroundProvider;
  messages: AIMessage[];
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
}

export type ChatClientResolver = (provider: PlaygroundProvider) => AIClient;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Reads a request body while enforcing a character limit as chunks arrive.
 *
 * A declared `Content-Length` larger than the worst-case UTF-8 byte size for
 * the character limit is rejected immediately. Otherwise the body is streamed
 * and reading stops (cancelling the stream) as soon as the decoded length
 * exceeds `maxChars`, so oversized payloads are never fully buffered in memory.
 */
async function readRequestBody(
  request: Request,
  maxChars: number,
): Promise<string> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredBytes = Number(contentLength);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxChars * 4) {
      throw new InvalidPromptError(
        `Request body exceeds ${maxChars} characters.`,
      );
    }
  }

  if (!request.body) {
    return "";
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      body += decoder.decode(value, { stream: true });
      if (body.length > maxChars) {
        await reader.cancel().catch(() => undefined);
        throw new InvalidPromptError(
          `Request body exceeds ${maxChars} characters.`,
        );
      }
    }
    body += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  return body;
}

function validateMessages(value: unknown): AIMessage[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new InvalidPromptError("messages must be a non-empty array.");
  }

  if (value.length > MAX_MESSAGES) {
    throw new InvalidPromptError(
      `messages may contain at most ${MAX_MESSAGES} items.`,
    );
  }

  let totalChars = 0;

  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new InvalidPromptError(
        `messages[${index}] must be an object.`,
      );
    }

    const role = item.role;
    if (typeof role !== "string" || !VALID_ROLES.has(role as AIMessageRole)) {
      throw new InvalidPromptError(
        `messages[${index}].role must be "system", "user", or "assistant".`,
      );
    }

    const content = item.content;
    if (typeof content !== "string" || content.trim().length === 0) {
      throw new InvalidPromptError(
        `messages[${index}].content must be a non-empty string.`,
      );
    }

    if (content.length > MAX_MESSAGE_CHARS) {
      throw new InvalidPromptError(
        `messages[${index}].content exceeds ${MAX_MESSAGE_CHARS} characters.`,
      );
    }

    totalChars += content.length;
    if (totalChars > MAX_TOTAL_MESSAGE_CHARS) {
      throw new InvalidPromptError(
        `Conversation exceeds ${MAX_TOTAL_MESSAGE_CHARS} characters.`,
      );
    }

    return { role: role as AIMessageRole, content };
  });
}

/**
 * Parses and validates a raw JSON request body for the playground chat route.
 * Throws `InvalidPromptError` for any client-side input problem.
 */
export function parseChatRequest(rawBody: string): ChatRequest {
  if (rawBody.trim().length === 0) {
    throw new InvalidPromptError("Request body must be valid JSON.");
  }

  if (rawBody.length > MAX_BODY_CHARS) {
    throw new InvalidPromptError(
      `Request body exceeds ${MAX_BODY_CHARS} characters.`,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new InvalidPromptError("Request body must be valid JSON.");
  }

  if (!isRecord(parsed)) {
    throw new InvalidPromptError("Request body must be a JSON object.");
  }

  if (!isPlaygroundProvider(parsed.provider)) {
    throw new InvalidPromptError('provider must be "mock" or "openai".');
  }

  const messages = validateMessages(parsed.messages);

  const request: ChatRequest = { provider: parsed.provider, messages };

  if (parsed.systemPrompt !== undefined) {
    if (
      typeof parsed.systemPrompt !== "string" ||
      parsed.systemPrompt.trim().length === 0
    ) {
      throw new InvalidPromptError(
        "systemPrompt must be a non-empty string when provided.",
      );
    }
    if (parsed.systemPrompt.length > MAX_SYSTEM_PROMPT_CHARS) {
      throw new InvalidPromptError(
        `systemPrompt exceeds ${MAX_SYSTEM_PROMPT_CHARS} characters.`,
      );
    }
    request.systemPrompt = parsed.systemPrompt;
  }

  if (parsed.temperature !== undefined) {
    if (
      typeof parsed.temperature !== "number" ||
      !Number.isFinite(parsed.temperature) ||
      parsed.temperature < 0 ||
      parsed.temperature > 2
    ) {
      throw new InvalidPromptError(
        "temperature must be a finite number between 0 and 2.",
      );
    }
    request.temperature = parsed.temperature;
  }

  if (parsed.maxTokens !== undefined) {
    if (
      typeof parsed.maxTokens !== "number" ||
      !Number.isInteger(parsed.maxTokens) ||
      parsed.maxTokens <= 0 ||
      parsed.maxTokens > MAX_TOKENS_LIMIT
    ) {
      throw new InvalidPromptError(
        `maxTokens must be an integer between 1 and ${MAX_TOKENS_LIMIT}.`,
      );
    }
    request.maxTokens = parsed.maxTokens;
  }

  return request;
}

const mockClient = createAIClient({
  provider: createMockProvider({ model: "promptbridge-mock", delayMs: 350 }),
});

function resolveDefaultClient(provider: PlaygroundProvider): AIClient {
  if (provider === "mock") {
    return mockClient;
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new InvalidConfigurationError(
      "OPENAI_API_KEY is not configured on the server.",
    );
  }

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  return createAIClient({
    provider: createOpenAICompatibleProvider({
      apiKey,
      model,
      timeoutMs: 30_000,
    }),
  });
}

function jsonError(code: string, message: string, status: number): Response {
  return Response.json({ error: message, code }, { status });
}

function validationErrorResponse(error: unknown): Response {
  if (error instanceof InvalidPromptError) {
    return jsonError("INVALID_REQUEST", error.message, 400);
  }
  return jsonError(
    "INVALID_REQUEST",
    "The request could not be processed.",
    400,
  );
}

function providerErrorResponse(error: unknown): Response {
  if (error instanceof InvalidConfigurationError) {
    return jsonError(
      "PROVIDER_NOT_CONFIGURED",
      "The OpenAI-compatible provider is not configured on the server. Set OPENAI_API_KEY to enable it.",
      503,
    );
  }

  if (error instanceof ProviderRequestError) {
    if (error.statusCode === 401 || error.statusCode === 403) {
      return jsonError(
        "PROVIDER_AUTH_FAILED",
        "The server's AI provider credentials were rejected.",
        502,
      );
    }
    return jsonError(
      "PROVIDER_ERROR",
      "The AI provider could not complete the request. Please try again.",
      502,
    );
  }

  if (error instanceof PromptBridgeError) {
    return jsonError(
      "PROVIDER_ERROR",
      "The AI provider returned an unexpected response.",
      502,
    );
  }

  return jsonError(
    "INTERNAL_ERROR",
    "Unable to generate a response.",
    500,
  );
}

/**
 * Creates a request handler for `/api/chat`.
 *
 * The resolver is injectable so tests can exercise provider failures without
 * making network requests. The default resolver uses the mock provider for
 * `mock` and reads `OPENAI_API_KEY` from the server environment for `openai`.
 */
export function createChatHandler(
  resolveClient: ChatClientResolver = resolveDefaultClient,
): (request: Request) => Promise<Response> {
  return async function handleChatRequest(request: Request): Promise<Response> {
    let payload: ChatRequest;

    try {
      const rawBody = await readRequestBody(request, MAX_BODY_CHARS);
      payload = parseChatRequest(rawBody);
    } catch (error) {
      return validationErrorResponse(error);
    }

    try {
      const client = resolveClient(payload.provider);
      const response = await client.generate({
        messages: payload.messages,
        ...(payload.systemPrompt !== undefined
          ? { systemPrompt: payload.systemPrompt }
          : {}),
        ...(payload.temperature !== undefined
          ? { temperature: payload.temperature }
          : {}),
        ...(payload.maxTokens !== undefined
          ? { maxTokens: payload.maxTokens }
          : {}),
      });

      return Response.json(response, { status: 200 });
    } catch (error) {
      return providerErrorResponse(error);
    }
  };
}

export const handleChatRequest = createChatHandler();
