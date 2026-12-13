/**
 * PromptBridge React integration entry point.
 *
 * Provides `useAIChat` for conversation state and `AIChat` for a ready-made
 * chat interface. Execute the AI client on your server and never expose
 * provider API credentials to browser code.
 */
export { PROMPTBRIDGE_VERSION } from "promptbridge";

export const PROMPTBRIDGE_REACT_VERSION = "0.1.0";

export { useAIChat } from "./hooks/useAIChat.js";
export { AIChat } from "./components/AIChat.js";

export type {
  AIChatErrorHandler,
  AIChatHandle,
  AIChatMessageHandler,
  AIChatProps,
  ChatMessage,
  ChatRole,
  InitialChatMessage,
  UseAIChatOptions,
  UseAIChatResult,
} from "./types/index.js";

export type { AIClient, AIMessage, AIMessageRole } from "./types/index.js";
