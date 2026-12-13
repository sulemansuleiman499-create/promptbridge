import type { CSSProperties } from "react";
import type { AIClient, AIMessage, AIMessageRole } from "promptbridge";

/**
 * Roles supported in a PromptBridge React conversation.
 * The React layer does not model `system` messages directly; use the
 * `systemPrompt` option instead.
 */
export type ChatRole = Extract<AIMessageRole, "user" | "assistant">;

/**
 * A message held in React conversation state with a stable render identity.
 */
export interface ChatMessage {
  /** Stable identifier suitable for use as a React list key. */
  id: string;
  /** Author of the message. */
  role: ChatRole;
  /** Text content of the message. */
  content: string;
  /** Unix timestamp (milliseconds) when the message was created. */
  createdAt: number;
}

/**
 * Minimal message shape accepted as initial conversation state.
 * Stable identifiers and timestamps are generated internally.
 */
export interface InitialChatMessage {
  /** Author of the message. */
  role: ChatRole;
  /** Text content of the message. */
  content: string;
}

/**
 * Callback invoked when a request fails.
 */
export type AIChatErrorHandler = (error: Error) => void;

/**
 * Callback invoked when an assistant message is appended to the conversation.
 */
export type AIChatMessageHandler = (message: ChatMessage) => void;

/**
 * Options accepted by the `useAIChat` hook.
 */
export interface UseAIChatOptions {
  /** PromptBridge AI client used to generate assistant responses. */
  client: AIClient;
  /** Optional system instruction forwarded to the AI client. */
  systemPrompt?: string;
  /** Optional sampling temperature forwarded to the AI client. */
  temperature?: number;
  /** Optional maximum number of tokens forwarded to the AI client. */
  maxTokens?: number;
  /** Optional conversation to seed the hook with. */
  initialMessages?: readonly InitialChatMessage[];
  /** Optional callback invoked when a request fails. */
  onError?: AIChatErrorHandler;
  /** Optional callback invoked when an assistant response is added. */
  onMessage?: AIChatMessageHandler;
}

/**
 * Values returned by the `useAIChat` hook.
 */
export interface UseAIChatResult {
  /** Conversation messages in chronological order. */
  messages: ChatMessage[];
  /**
   * Sends a user message and appends the assistant response.
   * Empty input and overlapping submissions are ignored.
   * Failures are surfaced through `error` rather than rejected promises.
   */
  sendMessage: (content: string) => Promise<void>;
  /** Whether a generation request is currently in flight. */
  isLoading: boolean;
  /** The most recent request error, or `null` when no error is present. */
  error: Error | null;
  /** Cancels any in-flight request and resets the conversation. */
  clearMessages: () => void;
  /** Aborts the current request without clearing conversation history. */
  cancel: () => void;
}

/**
 * Imperative handle exposed by the `AIChat` component via `ref`.
 * Useful for triggering sends from controls outside the component, such as
 * example prompts or keyboard shortcuts.
 */
export interface AIChatHandle {
  /** Sends a message through the same path as the built-in form. */
  sendMessage: (content: string) => Promise<void>;
  /** Cancels any in-flight request and resets the conversation. */
  clearMessages: () => void;
  /** Aborts the current request without clearing conversation history. */
  cancel: () => void;
  /** Moves keyboard focus to the message input. */
  focusInput: () => void;
}

/**
 * Props accepted by the `AIChat` component. Extends the hook options with
 * presentation overrides. All visual customization is optional.
 */
export interface AIChatProps extends UseAIChatOptions {
  /** Extra class name applied to the outer chat container. */
  className?: string;
  /** Inline style applied to the outer chat container. */
  style?: CSSProperties;
  /** Accessible heading text for the chat region. */
  title?: string;
  /** Placeholder shown in the message input. */
  placeholder?: string;
  /** Label for the send button. */
  sendLabel?: string;
  /** Label for the clear-conversation button. */
  clearLabel?: string;
  /** Label for the stop-generation button shown while loading. */
  stopLabel?: string;
  /** Text shown while the conversation is empty. */
  emptyStateText?: string;
  /** Disables input and submission. */
  disabled?: boolean;
  /** Hides the clear-conversation button when `false`. */
  showClearButton?: boolean;
}

/**
 * Re-exported Core types that are useful when working with the React SDK.
 */
export type { AIClient, AIMessage, AIMessageRole };
