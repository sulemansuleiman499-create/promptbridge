/**
 * PromptBridge Core SDK public entry point.
 *
 * Security notice: Execute PromptBridge providers on the server and protect
 * your server endpoints with appropriate authentication and authorization.
 * Never expose provider API credentials in browser code.
 */
export const PROMPTBRIDGE_VERSION = "0.1.0";

export { createAIClient } from "./client/index.js";
export {
  createMockProvider,
  createOpenAICompatibleProvider,
} from "./providers/index.js";

export {
  PromptBridgeError,
  InvalidConfigurationError,
  InvalidPromptError,
  ProviderRequestError,
  ProviderResponseError,
} from "./errors/index.js";
export type {
  PromptBridgeErrorCode,
  PromptBridgeErrorOptions,
} from "./errors/index.js";

export type {
  AIClient,
  AIClientConfig,
  AIMessage,
  AIMessageRole,
  GenerateOptions,
  GenerateOptionsBase,
  GenerateResponse,
  MockProviderConfig,
  OpenAICompatibleProviderConfig,
  ProviderAdapter,
  ProviderConfig,
  TokenUsage,
} from "./types/index.js";
