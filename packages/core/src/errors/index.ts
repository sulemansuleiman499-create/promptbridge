/**
 * Standardized error codes emitted by the PromptBridge SDK.
 */
export type PromptBridgeErrorCode =
  | "INVALID_CONFIGURATION"
  | "INVALID_INPUT"
  | "PROVIDER_REQUEST_FAILED"
  | "PROVIDER_RESPONSE_PARSE_ERROR";

/**
 * Additional metadata attached to PromptBridge SDK errors.
 */
export interface PromptBridgeErrorOptions {
  /** Identifier of the provider involved, if applicable. */
  provider?: string;
  /** HTTP status code returned by the provider, if applicable. */
  statusCode?: number;
  /** Underlying error cause (sanitized to avoid credential leakage). */
  cause?: unknown;
}

/**
 * Base error class for all errors thrown by PromptBridge.
 */
export class PromptBridgeError extends Error {
  readonly code: PromptBridgeErrorCode;
  readonly provider?: string;
  readonly statusCode?: number;

  constructor(
    message: string,
    code: PromptBridgeErrorCode,
    options: PromptBridgeErrorOptions = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.code = code;
    if (options.provider !== undefined) {
      this.provider = options.provider;
    }
    if (options.statusCode !== undefined) {
      this.statusCode = options.statusCode;
    }
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

/**
 * Thrown when client or provider configuration is missing or invalid.
 */
export class InvalidConfigurationError extends PromptBridgeError {
  constructor(message: string, options: PromptBridgeErrorOptions = {}) {
    super(message, "INVALID_CONFIGURATION", options);
  }
}

/**
 * Thrown when prompt input or generation options fail validation.
 */
export class InvalidPromptError extends PromptBridgeError {
  constructor(message: string, options: PromptBridgeErrorOptions = {}) {
    super(message, "INVALID_INPUT", options);
  }
}

/**
 * Thrown when a request to an AI provider fails (network error, timeout, HTTP error).
 */
export class ProviderRequestError extends PromptBridgeError {
  constructor(message: string, options: PromptBridgeErrorOptions = {}) {
    super(message, "PROVIDER_REQUEST_FAILED", options);
  }
}

/**
 * Thrown when a provider response is malformed or cannot be parsed safely.
 */
export class ProviderResponseError extends PromptBridgeError {
  constructor(message: string, options: PromptBridgeErrorOptions = {}) {
    super(message, "PROVIDER_RESPONSE_PARSE_ERROR", options);
  }
}

const REDACTED = "[REDACTED]";

/**
 * Redacts explicit secret values and common credential patterns from strings
 * before surfacing error messages.
 */
export function redactSecrets(
  input: string,
  secrets: readonly string[] = [],
): string {
  let sanitized = input;

  for (const secret of secrets) {
    const trimmed = secret.trim();
    if (trimmed.length > 0) {
      sanitized = sanitized.split(trimmed).join(REDACTED);
    }
    if (secret.length > 0 && secret !== trimmed) {
      sanitized = sanitized.split(secret).join(REDACTED);
    }
  }

  sanitized = sanitized
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]+/gi, `$1${REDACTED}`)
    .replace(/\bsk-(?:proj-)?[A-Za-z0-9_-]{8,}\b/g, REDACTED)
    .replace(
      /\b(api[_-]?key|authorization|x-api-key)\s*([:=])\s*([^\s,;]+)/gi,
      `$1$2${REDACTED}`,
    );

  return sanitized;
}
