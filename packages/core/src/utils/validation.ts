import { InvalidConfigurationError, InvalidPromptError } from "../errors/index.js";
import type { AIMessage, AIMessageRole, GenerateOptions } from "../types/index.js";

const VALID_ROLES = new Set<AIMessageRole>(["system", "user", "assistant"]);

/**
 * Type guard checking whether a value is a non-null plain record object.
 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Checks whether a value is a non-empty string after trimming whitespace.
 */
export function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function createError(
  kind: "config" | "input",
  message: string,
): InvalidConfigurationError | InvalidPromptError {
  return kind === "config"
    ? new InvalidConfigurationError(message)
    : new InvalidPromptError(message);
}

export function assertValidOptionalSystemPrompt(
  value: unknown,
  fieldName: string,
  errorKind: "config" | "input",
): void {
  if (value !== undefined && !isNonEmptyString(value)) {
    throw createError(errorKind, `${fieldName} must be a non-empty string when provided.`);
  }
}

export function assertValidOptionalTemperature(
  value: unknown,
  fieldName: string,
  errorKind: "config" | "input",
): void {
  if (
    value !== undefined &&
    (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 2)
  ) {
    throw createError(
      errorKind,
      `${fieldName} must be a finite number between 0 and 2.`,
    );
  }
}

export function assertValidOptionalMaxTokens(
  value: unknown,
  fieldName: string,
  errorKind: "config" | "input",
): void {
  if (
    value !== undefined &&
    (typeof value !== "number" || !Number.isInteger(value) || value <= 0)
  ) {
    throw createError(errorKind, `${fieldName} must be a positive integer.`);
  }
}

function validateMessages(rawMessages: unknown): AIMessage[] {
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    throw new InvalidPromptError("messages must be a non-empty array.");
  }

  return rawMessages.map((item, index) => {
    if (!isRecord(item)) {
      throw new InvalidPromptError(`Message at index ${index} must be an object.`);
    }

    if (typeof item.role !== "string" || !VALID_ROLES.has(item.role as AIMessageRole)) {
      throw new InvalidPromptError(
        `Message at index ${index} has invalid role. Expected "system", "user", or "assistant".`,
      );
    }

    if (!isNonEmptyString(item.content)) {
      throw new InvalidPromptError(
        `Message at index ${index} must have non-empty string content.`,
      );
    }

    return {
      role: item.role as AIMessageRole,
      content: item.content,
    };
  });
}

/**
 * Validates GenerateOptions input and returns a normalized copy.
 */
export function validateGenerateOptions(options: GenerateOptions): GenerateOptions {
  if (!isRecord(options)) {
    throw new InvalidPromptError("Generate options must be an object.");
  }

  const hasPrompt = options.prompt !== undefined;
  const hasMessages = options.messages !== undefined;

  if (hasPrompt && hasMessages) {
    throw new InvalidPromptError(
      "Provide either prompt or messages, not both.",
    );
  }

  if (!hasPrompt && !hasMessages) {
    throw new InvalidPromptError(
      "Either prompt or messages must be provided.",
    );
  }

  assertValidOptionalSystemPrompt(options.systemPrompt, "systemPrompt", "input");
  assertValidOptionalTemperature(options.temperature, "temperature", "input");
  assertValidOptionalMaxTokens(options.maxTokens, "maxTokens", "input");

  if (options.signal !== undefined) {
    if (
      typeof options.signal !== "object" ||
      options.signal === null ||
      typeof options.signal.aborted !== "boolean" ||
      typeof options.signal.addEventListener !== "function"
    ) {
      throw new InvalidPromptError("signal must be a valid AbortSignal.");
    }
  }

  const shared = {
    ...(options.systemPrompt !== undefined ? { systemPrompt: options.systemPrompt } : {}),
    ...(options.temperature !== undefined ? { temperature: options.temperature } : {}),
    ...(options.maxTokens !== undefined ? { maxTokens: options.maxTokens } : {}),
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  };

  if (hasMessages) {
    return {
      messages: validateMessages(options.messages),
      ...shared,
    };
  }

  if (!isNonEmptyString(options.prompt)) {
    throw new InvalidPromptError("Prompt must be a non-empty string.");
  }

  return {
    prompt: options.prompt,
    ...shared,
  };
}

/**
 * Converts validated GenerateOptions (prompt or structured messages) into a
 * normalized chronological list of AIMessage entries.
 */
export function resolveMessages(options: GenerateOptions): AIMessage[] {
  const result: AIMessage[] = [];

  if (options.systemPrompt !== undefined) {
    result.push({ role: "system", content: options.systemPrompt });
  }

  if (options.messages !== undefined) {
    for (const message of options.messages) {
      result.push({ role: message.role, content: message.content });
    }
  } else if (options.prompt !== undefined) {
    result.push({ role: "user", content: options.prompt });
  }

  return result;
}
