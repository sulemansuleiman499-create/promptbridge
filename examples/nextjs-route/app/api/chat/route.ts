import {
  createAIClient,
  createOpenAICompatibleProvider,
  InvalidConfigurationError,
  InvalidPromptError,
  PromptBridgeError,
  ProviderRequestError,
  type AIMessage,
  type AIMessageRole,
} from "promptbridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 64_000;
const MAX_MESSAGES = 30;
const MAX_MESSAGE_CHARS = 4_000;
const MAX_SYSTEM_PROMPT_CHARS = 4_000;
const MAX_TOKENS_LIMIT = 2_048;

const VALID_ROLES: ReadonlySet<AIMessageRole> = new Set([
  "system",
  "user",
  "assistant",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMessages(value: unknown): AIMessage[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) {
    throw new InvalidPromptError(
      `messages must be a non-empty array of at most ${MAX_MESSAGES} items.`,
    );
  }

  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new InvalidPromptError(`messages[${index}] must be an object.`);
    }

    const role = item.role;
    if (typeof role !== "string" || !VALID_ROLES.has(role as AIMessageRole)) {
      throw new InvalidPromptError(
        `messages[${index}].role must be "system", "user", or "assistant".`,
      );
    }

    const content = item.content;
    if (
      typeof content !== "string" ||
      content.trim().length === 0 ||
      content.length > MAX_MESSAGE_CHARS
    ) {
      throw new InvalidPromptError(`messages[${index}].content is invalid.`);
    }

    return { role: role as AIMessageRole, content };
  });
}

function parseOptionalOptions(body: Record<string, unknown>): {
  systemPrompt?: string;
  temperature?: number;
  maxTokens?: number;
} {
  const options: {
    systemPrompt?: string;
    temperature?: number;
    maxTokens?: number;
  } = {};

  if (body.systemPrompt !== undefined) {
    if (
      typeof body.systemPrompt !== "string" ||
      body.systemPrompt.trim().length === 0 ||
      body.systemPrompt.length > MAX_SYSTEM_PROMPT_CHARS
    ) {
      throw new InvalidPromptError("systemPrompt is invalid.");
    }
    options.systemPrompt = body.systemPrompt;
  }

  if (body.temperature !== undefined) {
    if (
      typeof body.temperature !== "number" ||
      !Number.isFinite(body.temperature) ||
      body.temperature < 0 ||
      body.temperature > 2
    ) {
      throw new InvalidPromptError("temperature must be between 0 and 2.");
    }
    options.temperature = body.temperature;
  }

  if (body.maxTokens !== undefined) {
    if (
      typeof body.maxTokens !== "number" ||
      !Number.isInteger(body.maxTokens) ||
      body.maxTokens <= 0 ||
      body.maxTokens > MAX_TOKENS_LIMIT
    ) {
      throw new InvalidPromptError("maxTokens is invalid.");
    }
    options.maxTokens = body.maxTokens;
  }

  return options;
}

function getClient() {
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

function json(status: number, body: unknown): Response {
  return Response.json(body, { status });
}

export async function POST(request: Request): Promise<Response> {
  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return json(400, {
      error: "Unable to read request body.",
      code: "INVALID_REQUEST",
    });
  }

  if (raw.length > MAX_BODY_CHARS) {
    return json(413, {
      error: `Request body exceeds ${MAX_BODY_CHARS} characters.`,
      code: "INVALID_REQUEST",
    });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, {
      error: "Request body must be valid JSON.",
      code: "INVALID_REQUEST",
    });
  }

  try {
    if (!isRecord(body)) {
      throw new InvalidPromptError("Request body must be a JSON object.");
    }

    const messages = parseMessages(body.messages);
    const options = parseOptionalOptions(body);
    const response = await getClient().generate({ messages, ...options });
    return json(200, response);
  } catch (error) {
    if (error instanceof InvalidPromptError) {
      return json(400, { error: error.message, code: "INVALID_REQUEST" });
    }

    if (error instanceof InvalidConfigurationError) {
      return json(503, {
        error: "The AI provider is not configured on the server.",
        code: "PROVIDER_NOT_CONFIGURED",
      });
    }

    if (
      error instanceof ProviderRequestError &&
      (error.statusCode === 401 || error.statusCode === 403)
    ) {
      return json(502, {
        error: "The server's AI provider credentials were rejected.",
        code: "PROVIDER_AUTH_FAILED",
      });
    }

    if (error instanceof PromptBridgeError) {
      return json(502, {
        error: "The AI provider could not complete the request.",
        code: "PROVIDER_ERROR",
      });
    }

    return json(500, {
      error: "Unable to generate a response.",
      code: "INTERNAL_ERROR",
    });
  }
}
