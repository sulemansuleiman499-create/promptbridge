import {
  InvalidConfigurationError,
  PromptBridgeError,
  ProviderRequestError,
  ProviderResponseError,
  redactSecrets,
} from "../errors/index.js";
import type {
  GenerateOptions,
  GenerateResponse,
  MockProviderConfig,
  ProviderAdapter,
} from "../types/index.js";
import {
  isNonEmptyString,
  isRecord,
  resolveMessages,
  validateGenerateOptions,
} from "../utils/validation.js";

const DEFAULT_MOCK_MODEL = "mock-model";
const MOCK_PROVIDER_NAME = "mock";

function countTokensEstimate(text: string): number {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return 0;
  }
  return trimmed.split(/\s+/).length;
}

function waitWithSignal(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      new ProviderRequestError("Request was aborted.", {
        provider: MOCK_PROVIDER_NAME,
      }),
    );
  }

  if (delayMs <= 0) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(
        new ProviderRequestError("Request was aborted.", {
          provider: MOCK_PROVIDER_NAME,
        }),
      );
    };

    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Creates a deterministic mock AI provider for local development and testing.
 * Requires no API credentials or network access.
 */
export function createMockProvider(config: MockProviderConfig = {}): ProviderAdapter {
  if (!isRecord(config)) {
    throw new InvalidConfigurationError("Mock provider config must be an object.", {
      provider: MOCK_PROVIDER_NAME,
    });
  }

  const model = config.model ?? DEFAULT_MOCK_MODEL;
  if (!isNonEmptyString(model)) {
    throw new InvalidConfigurationError("Mock provider model must be a non-empty string.", {
      provider: MOCK_PROVIDER_NAME,
    });
  }

  const delayMs = config.delayMs ?? 0;
  if (typeof delayMs !== "number" || !Number.isFinite(delayMs) || delayMs < 0) {
    throw new InvalidConfigurationError(
      "Mock provider delayMs must be a non-negative finite number.",
      { provider: MOCK_PROVIDER_NAME },
    );
  }

  if (
    config.responseText !== undefined &&
    typeof config.responseText !== "string" &&
    typeof config.responseText !== "function"
  ) {
    throw new InvalidConfigurationError(
      "Mock provider responseText must be a string or a formatter function.",
      { provider: MOCK_PROVIDER_NAME },
    );
  }

  if (config.simulateError !== undefined && !(config.simulateError instanceof Error)) {
    throw new InvalidConfigurationError(
      "Mock provider simulateError must be an Error instance.",
      { provider: MOCK_PROVIDER_NAME },
    );
  }

  const responseText = config.responseText;
  const simulateError = config.simulateError;

  return {
    name: MOCK_PROVIDER_NAME,

    async generate(options: GenerateOptions): Promise<GenerateResponse> {
      const validated = validateGenerateOptions(options);

      await waitWithSignal(delayMs, validated.signal);

      if (simulateError) {
        if (simulateError instanceof PromptBridgeError) {
          throw simulateError;
        }
        const message =
          simulateError instanceof Error && simulateError.message
            ? simulateError.message
            : "Simulated provider failure.";
        throw new ProviderRequestError(redactSecrets(message), {
          provider: MOCK_PROVIDER_NAME,
        });
      }

      const resolvedMessages = resolveMessages(validated);

      let text: string;
      if (typeof responseText === "function") {
        const formatted = responseText(validated);
        if (typeof formatted !== "string") {
          throw new ProviderResponseError(
            "Mock provider responseText formatter must return a string.",
            { provider: MOCK_PROVIDER_NAME },
          );
        }
        text = formatted;
      } else if (typeof responseText === "string") {
        text = responseText;
      } else {
        const lastUserMessage = [...resolvedMessages]
          .reverse()
          .find((m) => m.role === "user");
        const fallbackMessage = resolvedMessages[resolvedMessages.length - 1];
        const sourceText = lastUserMessage?.content ?? fallbackMessage?.content ?? "";
        text = `Mock response for: ${sourceText.trim()}`;
      }

      const promptTokens = resolvedMessages.reduce(
        (sum, message) => sum + countTokensEstimate(message.content),
        0,
      );
      const completionTokens = countTokensEstimate(text);

      return {
        text,
        provider: MOCK_PROVIDER_NAME,
        model,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: promptTokens + completionTokens,
        },
      };
    },
  };
}
