import {
  InvalidConfigurationError,
  PromptBridgeError,
  ProviderRequestError,
  ProviderResponseError,
  redactSecrets,
} from "../errors/index.js";
import type {
  AIClient,
  AIClientConfig,
  GenerateOptions,
  GenerateResponse,
  ProviderAdapter,
  TokenUsage,
} from "../types/index.js";
import {
  assertValidOptionalMaxTokens,
  assertValidOptionalSystemPrompt,
  assertValidOptionalTemperature,
  isNonEmptyString,
  isRecord,
  validateGenerateOptions,
} from "../utils/validation.js";

function isValidProviderAdapter(value: unknown): value is ProviderAdapter {
  return (
    isRecord(value) &&
    isNonEmptyString(value.name) &&
    typeof value.generate === "function"
  );
}

function normalizeTokenUsage(rawUsage: unknown): TokenUsage | undefined {
  if (!isRecord(rawUsage)) {
    return undefined;
  }

  const normalized: TokenUsage = {};
  if (
    typeof rawUsage.promptTokens === "number" &&
    Number.isFinite(rawUsage.promptTokens) &&
    rawUsage.promptTokens >= 0
  ) {
    normalized.promptTokens = rawUsage.promptTokens;
  }
  if (
    typeof rawUsage.completionTokens === "number" &&
    Number.isFinite(rawUsage.completionTokens) &&
    rawUsage.completionTokens >= 0
  ) {
    normalized.completionTokens = rawUsage.completionTokens;
  }
  if (
    typeof rawUsage.totalTokens === "number" &&
    Number.isFinite(rawUsage.totalTokens) &&
    rawUsage.totalTokens >= 0
  ) {
    normalized.totalTokens = rawUsage.totalTokens;
  }

  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

function normalizeProviderResponse(
  rawResponse: unknown,
  fallbackProviderName: string,
): GenerateResponse {
  if (!isRecord(rawResponse) || typeof rawResponse.text !== "string") {
    throw new ProviderResponseError(
      "Provider returned an invalid response without generated text.",
      { provider: fallbackProviderName },
    );
  }

  if (!isNonEmptyString(rawResponse.model)) {
    throw new ProviderResponseError(
      "Provider returned an invalid response without a model identifier.",
      { provider: fallbackProviderName },
    );
  }

  const provider = isNonEmptyString(rawResponse.provider)
    ? rawResponse.provider
    : fallbackProviderName;

  const usage = normalizeTokenUsage(rawResponse.usage);

  return {
    text: rawResponse.text,
    provider,
    model: rawResponse.model,
    ...(usage !== undefined ? { usage } : {}),
  };
}

/**
 * Creates a unified PromptBridge AI client backed by a configured provider adapter.
 *
 * Security note: Execute AI client requests on your server behind your own
 * authentication and authorization controls. Never expose provider credentials
 * to browser code.
 */
export function createAIClient(config: AIClientConfig): AIClient {
  if (!isRecord(config)) {
    throw new InvalidConfigurationError("AI client config must be an object.");
  }

  if (!isValidProviderAdapter(config.provider)) {
    throw new InvalidConfigurationError(
      "AI client requires a valid provider adapter with a name and generate() method.",
    );
  }

  assertValidOptionalSystemPrompt(
    config.defaultSystemPrompt,
    "defaultSystemPrompt",
    "config",
  );
  assertValidOptionalTemperature(
    config.defaultTemperature,
    "defaultTemperature",
    "config",
  );
  assertValidOptionalMaxTokens(
    config.defaultMaxTokens,
    "defaultMaxTokens",
    "config",
  );

  const { provider, defaultSystemPrompt, defaultTemperature, defaultMaxTokens } = config;

  return {
    provider: provider.name,

    async generate(options: GenerateOptions): Promise<GenerateResponse> {
      const validated = validateGenerateOptions(options);

      const sharedDefaults = {
        ...(validated.systemPrompt !== undefined
          ? { systemPrompt: validated.systemPrompt }
          : defaultSystemPrompt !== undefined
            ? { systemPrompt: defaultSystemPrompt }
            : {}),
        ...(validated.temperature !== undefined
          ? { temperature: validated.temperature }
          : defaultTemperature !== undefined
            ? { temperature: defaultTemperature }
            : {}),
        ...(validated.maxTokens !== undefined
          ? { maxTokens: validated.maxTokens }
          : defaultMaxTokens !== undefined
            ? { maxTokens: defaultMaxTokens }
            : {}),
        ...(validated.signal !== undefined ? { signal: validated.signal } : {}),
      };

      const mergedOptions: GenerateOptions =
        validated.messages !== undefined
          ? { messages: validated.messages, ...sharedDefaults }
          : { prompt: validated.prompt, ...sharedDefaults };

      let rawResponse: GenerateResponse;
      try {
        rawResponse = await provider.generate(mergedOptions);
      } catch (error) {
        if (error instanceof PromptBridgeError) {
          throw error;
        }

        const rawMessage =
          error instanceof Error && error.message
            ? error.message
            : "Provider execution failed.";
        throw new ProviderRequestError(redactSecrets(rawMessage), {
          provider: provider.name,
        });
      }

      return normalizeProviderResponse(rawResponse, provider.name);
    },
  };
}
