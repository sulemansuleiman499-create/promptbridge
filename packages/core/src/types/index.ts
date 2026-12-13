/**
 * Supported message author roles for structured conversations.
 */
export type AIMessageRole = "system" | "user" | "assistant";

/**
 * A single structured conversation message.
 */
export interface AIMessage {
  /** Role of the message author. */
  role: AIMessageRole;
  /** Non-empty text content of the message. */
  content: string;
}

/**
 * Token usage metadata reported by an AI provider.
 */
export interface TokenUsage {
  /** Number of tokens in the input prompt. */
  promptTokens?: number;
  /** Number of tokens in the generated completion. */
  completionTokens?: number;
  /** Total tokens consumed by the request. */
  totalTokens?: number;
}

/**
 * Shared optional generation parameters across prompt and message inputs.
 */
export interface GenerateOptionsBase {
  /** Optional system instruction to guide model behavior. */
  systemPrompt?: string;
  /** Optional sampling temperature (0 to 2). */
  temperature?: number;
  /** Optional maximum number of tokens to generate. */
  maxTokens?: number;
  /** Optional signal to cancel an in-flight request. */
  signal?: AbortSignal;
}

/**
 * Input options for generating a response from an AI client or provider.
 * Provide either `prompt` for single-turn generation or `messages` for
 * structured conversation history, but not both.
 */
export type GenerateOptions = GenerateOptionsBase &
  (
    | {
        /** User prompt text sent to the AI model. */
        prompt: string;
        messages?: never;
      }
    | {
        prompt?: never;
        /** Structured conversation history sent to the AI model. */
        messages: readonly AIMessage[];
      }
  );

/**
 * Normalized response returned by all PromptBridge providers.
 */
export interface GenerateResponse {
  /** Generated text content. */
  text: string;
  /** Identifier of the provider that produced this response. */
  provider: string;
  /** Model identifier used for generation. */
  model: string;
  /** Optional token usage metadata when reported by the provider. */
  usage?: TokenUsage;
}

/**
 * Base configuration shared across provider adapters.
 */
export interface ProviderConfig {
  /** Model identifier used by the provider. */
  model?: string;
}

/**
 * Configuration for the deterministic mock provider.
 */
export interface MockProviderConfig extends ProviderConfig {
  /** Model identifier reported in mock responses. Defaults to "mock-model". */
  model?: string;
  /** Static text or deterministic generator function for mock responses. */
  responseText?: string | ((options: GenerateOptions) => string);
  /** Optional simulated delay in milliseconds (non-negative finite number). */
  delayMs?: number;
  /** Optional error to throw when generate() is invoked, useful for testing failures. */
  simulateError?: Error;
}

/**
 * Configuration for the OpenAI-compatible chat completions provider.
 *
 * Security note: API keys must remain on the server and must never be
 * exposed to browser code.
 */
export interface OpenAICompatibleProviderConfig extends ProviderConfig {
  /** Provider API key sent as a Bearer token. Must not be empty. */
  apiKey: string;
  /** Model identifier to request (for example, "gpt-4o-mini"). */
  model: string;
  /** Optional API base URL. Defaults to "https://api.openai.com/v1". */
  baseUrl?: string;
  /** Optional custom fetch implementation (defaults to global fetch). */
  fetch?: typeof fetch;
  /** Optional request timeout in milliseconds. */
  timeoutMs?: number;
  /** Optional additional HTTP headers included on requests. */
  headers?: Record<string, string>;
  /** Optional provider name reported in responses and errors. Defaults to "openai-compatible". */
  providerName?: string;
}

/**
 * Adapter interface implemented by all PromptBridge AI providers.
 */
export interface ProviderAdapter {
  /** Unique provider identifier (e.g. "mock", "openai-compatible"). */
  readonly name: string;
  /** Executes a generation request and returns a normalized response. */
  generate(options: GenerateOptions): Promise<GenerateResponse>;
}

/**
 * Configuration options for creating a PromptBridge AI client.
 */
export interface AIClientConfig {
  /** Provider adapter instance used to fulfill AI requests. */
  provider: ProviderAdapter;
  /** Default system prompt applied when GenerateOptions.systemPrompt is omitted. */
  defaultSystemPrompt?: string;
  /** Default temperature applied when GenerateOptions.temperature is omitted. */
  defaultTemperature?: number;
  /** Default maxTokens applied when GenerateOptions.maxTokens is omitted. */
  defaultMaxTokens?: number;
}

/**
 * Public PromptBridge AI client interface.
 */
export interface AIClient {
  /** Identifier of the configured provider adapter. */
  readonly provider: string;
  /** Validates input, invokes the provider, and returns a normalized response. */
  generate(options: GenerateOptions): Promise<GenerateResponse>;
}
