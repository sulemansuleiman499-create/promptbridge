import {
  InvalidConfigurationError,
  ProviderRequestError,
  ProviderResponseError,
  redactSecrets,
} from "../errors/index.js";
import type {
  GenerateOptions,
  GenerateResponse,
  OpenAICompatibleProviderConfig,
  ProviderAdapter,
  TokenUsage,
} from "../types/index.js";
import {
  isNonEmptyString,
  isRecord,
  resolveMessages,
  validateGenerateOptions,
} from "../utils/validation.js";

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_PROVIDER_NAME = "openai-compatible";
const MAX_ERROR_DETAIL_LENGTH = 400;

function normalizeBaseUrl(rawBaseUrl: string | undefined, providerName: string): string {
  if (rawBaseUrl === undefined) {
    return DEFAULT_BASE_URL;
  }

  if (!isNonEmptyString(rawBaseUrl)) {
    throw new InvalidConfigurationError("baseUrl must be a non-empty URL string.", {
      provider: providerName,
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawBaseUrl.trim());
  } catch {
    throw new InvalidConfigurationError("baseUrl must be a valid URL.", {
      provider: providerName,
    });
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new InvalidConfigurationError("baseUrl must use http or https protocol.", {
      provider: providerName,
    });
  }

  return parsed.toString().replace(/\/+$/, "");
}

function validateHeaders(
  headers: Record<string, string> | undefined,
  providerName: string,
): Record<string, string> {
  if (headers === undefined) {
    return {};
  }

  if (!isRecord(headers)) {
    throw new InvalidConfigurationError("headers must be a plain object of string values.", {
      provider: providerName,
    });
  }

  const normalized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    if (typeof value !== "string") {
      throw new InvalidConfigurationError(
        `Header "${key}" must have a string value.`,
        { provider: providerName },
      );
    }
    if (key.toLowerCase() !== "authorization") {
      normalized[key] = value;
    }
  }
  return normalized;
}

function readOptionalTokenCount(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  return undefined;
}

function parseUsage(rawUsage: unknown): TokenUsage | undefined {
  if (!isRecord(rawUsage)) {
    return undefined;
  }

  const promptTokens = readOptionalTokenCount(rawUsage.prompt_tokens);
  const completionTokens = readOptionalTokenCount(rawUsage.completion_tokens);
  const totalTokens = readOptionalTokenCount(rawUsage.total_tokens);

  if (
    promptTokens === undefined &&
    completionTokens === undefined &&
    totalTokens === undefined
  ) {
    return undefined;
  }

  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
  };
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, maxLength)}...`;
}

async function extractSafeHttpErrorDetail(
  response: Response,
  apiKey: string,
): Promise<string> {
  let rawBody = "";
  try {
    rawBody = await response.text();
  } catch {
    return "";
  }

  if (!rawBody.trim()) {
    return "";
  }

  let detail = rawBody.trim();
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (isRecord(parsed)) {
      if (isRecord(parsed.error) && typeof parsed.error.message === "string") {
        detail = parsed.error.message;
      } else if (typeof parsed.message === "string") {
        detail = parsed.message;
      }
    }
  } catch {
    // Non-JSON error body; keep trimmed raw text for sanitization.
  }

  return truncateText(redactSecrets(detail, [apiKey]), MAX_ERROR_DETAIL_LENGTH);
}

/**
 * Creates a provider adapter for any OpenAI-compatible chat completions API.
 *
 * Security note: This provider must only run on the server. Never pass or
 * bundle API keys into browser-facing client code.
 */
export function createOpenAICompatibleProvider(
  config: OpenAICompatibleProviderConfig,
): ProviderAdapter {
  const preliminaryName = isRecord(config) && isNonEmptyString(config.providerName)
    ? config.providerName.trim()
    : DEFAULT_PROVIDER_NAME;

  if (!isRecord(config)) {
    throw new InvalidConfigurationError(
      "OpenAI-compatible provider config must be an object.",
      { provider: preliminaryName },
    );
  }

  if (config.providerName !== undefined && !isNonEmptyString(config.providerName)) {
    throw new InvalidConfigurationError("providerName must be a non-empty string.", {
      provider: DEFAULT_PROVIDER_NAME,
    });
  }

  const providerName = preliminaryName;

  if (!isNonEmptyString(config.apiKey)) {
    throw new InvalidConfigurationError(
      "OpenAI-compatible provider requires a non-empty apiKey.",
      { provider: providerName },
    );
  }

  if (!isNonEmptyString(config.model)) {
    throw new InvalidConfigurationError(
      "OpenAI-compatible provider requires a non-empty model.",
      { provider: providerName },
    );
  }

  if (
    config.timeoutMs !== undefined &&
    (typeof config.timeoutMs !== "number" ||
      !Number.isFinite(config.timeoutMs) ||
      config.timeoutMs <= 0)
  ) {
    throw new InvalidConfigurationError(
      "timeoutMs must be a positive finite number.",
      { provider: providerName },
    );
  }

  const fetchImpl = config.fetch ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    throw new InvalidConfigurationError(
      "No fetch implementation available. Provide fetch in config or run in an environment with global fetch.",
      { provider: providerName },
    );
  }

  const apiKey = config.apiKey.trim();
  const model = config.model.trim();
  const baseUrl = normalizeBaseUrl(config.baseUrl, providerName);
  const endpoint = `${baseUrl}/chat/completions`;
  const customHeaders = validateHeaders(config.headers, providerName);
  const timeoutMs = config.timeoutMs;

  return {
    name: providerName,

    async generate(options: GenerateOptions): Promise<GenerateResponse> {
      const validated = validateGenerateOptions(options);

      if (validated.signal?.aborted) {
        throw new ProviderRequestError("Provider request was aborted.", {
          provider: providerName,
        });
      }

      const messages = resolveMessages(validated);

      const requestBody: Record<string, unknown> = {
        model,
        messages,
      };
      if (validated.temperature !== undefined) {
        requestBody.temperature = validated.temperature;
      }
      if (validated.maxTokens !== undefined) {
        requestBody.max_tokens = validated.maxTokens;
      }

      const controller = new AbortController();
      let timedOut = false;
      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      const onExternalAbort = (): void => {
        controller.abort();
      };

      if (validated.signal) {
        validated.signal.addEventListener("abort", onExternalAbort, { once: true });
      }

      if (timeoutMs !== undefined) {
        timeoutId = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs);
      }

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        ...customHeaders,
        Authorization: `Bearer ${apiKey}`,
      };

      const createRequestFailure = (error: unknown): ProviderRequestError => {
        if (timedOut) {
          return new ProviderRequestError(
            `Provider request timed out after ${timeoutMs}ms.`,
            { provider: providerName },
          );
        }

        if (validated.signal?.aborted) {
          return new ProviderRequestError("Provider request was aborted.", {
            provider: providerName,
          });
        }

        const rawMessage =
          error instanceof Error && error.message
            ? error.message
            : "Network request failed.";
        return new ProviderRequestError(
          `Provider request failed: ${redactSecrets(rawMessage, [apiKey])}`,
          { provider: providerName },
        );
      };

      let response: Response;
      let data: unknown;

      try {
        try {
          response = await fetchImpl(endpoint, {
            method: "POST",
            headers,
            body: JSON.stringify(requestBody),
            signal: controller.signal,
          });
        } catch (error) {
          throw createRequestFailure(error);
        }

        if (!response.ok) {
          const detail = await extractSafeHttpErrorDetail(response, apiKey);
          if (timedOut || validated.signal?.aborted) {
            throw createRequestFailure(undefined);
          }
          const suffix = detail ? `: ${detail}` : ".";
          throw new ProviderRequestError(
            `Provider request failed with status ${response.status}${suffix}`,
            {
              provider: providerName,
              statusCode: response.status,
            },
          );
        }

        try {
          data = await response.json();
        } catch (error) {
          if (timedOut || validated.signal?.aborted) {
            throw createRequestFailure(error);
          }
          throw new ProviderResponseError(
            "Provider returned an invalid JSON response.",
            {
              provider: providerName,
              statusCode: response.status,
            },
          );
        }
      } finally {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId);
        }
        validated.signal?.removeEventListener("abort", onExternalAbort);
      }

      if (!isRecord(data) || !Array.isArray(data.choices) || data.choices.length === 0) {
        throw new ProviderResponseError(
          "Provider response is missing a non-empty choices array.",
          {
            provider: providerName,
            statusCode: response.status,
          },
        );
      }

      const firstChoice: unknown = data.choices[0];
      if (!isRecord(firstChoice) || !isRecord(firstChoice.message)) {
        throw new ProviderResponseError(
          "Provider response choice is missing a valid message object.",
          {
            provider: providerName,
            statusCode: response.status,
          },
        );
      }

      const content = firstChoice.message.content;
      if (typeof content !== "string") {
        throw new ProviderResponseError(
          "Provider response message is missing string content.",
          {
            provider: providerName,
            statusCode: response.status,
          },
        );
      }

      const resolvedModel = isNonEmptyString(data.model) ? data.model : model;
      const usage = parseUsage(data.usage);

      return {
        text: content,
        provider: providerName,
        model: resolvedModel,
        ...(usage !== undefined ? { usage } : {}),
      };
    },
  };
}
