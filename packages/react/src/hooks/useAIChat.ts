import { useCallback, useEffect, useRef, useState } from "react";
import type { AIMessage } from "promptbridge";
import type {
  ChatMessage,
  ChatRole,
  InitialChatMessage,
  UseAIChatOptions,
  UseAIChatResult,
} from "../types/index.js";

let messageSequence = 0;

function createMessageId(): string {
  messageSequence += 1;
  return `pb-msg-${Date.now().toString(36)}-${messageSequence.toString(36)}`;
}

function createMessage(role: ChatRole, content: string): ChatMessage {
  return {
    id: createMessageId(),
    role,
    content,
    createdAt: Date.now(),
  };
}

function toAIMessages(messages: readonly ChatMessage[]): AIMessage[] {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));
}

function normalizeError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }
  if (typeof error === "string" && error.trim().length > 0) {
    return new Error(error);
  }
  return new Error("The AI request failed.");
}

/**
 * Manages an AI conversation backed by a PromptBridge `AIClient`.
 *
 * The hook keeps user and assistant messages in state, prevents overlapping
 * requests, exposes loading and error state, and aborts in-flight requests on
 * unmount. `sendMessage` resolves even when the request fails; failures are
 * reported through the returned `error` value (and optional `onError`).
 */
export function useAIChat(options: UseAIChatOptions): UseAIChatResult {
  const { client, systemPrompt, temperature, maxTokens, initialMessages } = options;

  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    initialMessages && initialMessages.length > 0
      ? initialMessages.map((message: InitialChatMessage) =>
          createMessage(message.role, message.content),
        )
      : [],
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const messagesRef = useRef<ChatMessage[]>(messages);
  const loadingRef = useRef(false);
  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  const onErrorRef = useRef(options.onError);
  const onMessageRef = useRef(options.onMessage);
  useEffect(() => {
    onErrorRef.current = options.onError;
  }, [options.onError]);
  useEffect(() => {
    onMessageRef.current = options.onMessage;
  }, [options.onMessage]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  const commitMessages = useCallback((next: ChatMessage[]): void => {
    messagesRef.current = next;
    if (mountedRef.current) {
      setMessages(next);
    }
  }, []);

  const commitError = useCallback((next: Error | null): void => {
    if (mountedRef.current) {
      setError(next);
    }
  }, []);

  const commitLoading = useCallback((next: boolean): void => {
    loadingRef.current = next;
    if (mountedRef.current) {
      setIsLoading(next);
    }
  }, []);

  const sendMessage = useCallback(
    async (content: string): Promise<void> => {
      if (typeof content !== "string") {
        return;
      }

      const trimmed = content.trim();
      if (trimmed.length === 0 || loadingRef.current) {
        return;
      }

      const userMessage = createMessage("user", trimmed);
      const history = [...messagesRef.current, userMessage];
      commitMessages(history);
      commitError(null);
      commitLoading(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await client.generate({
          messages: toAIMessages(history),
          ...(systemPrompt !== undefined ? { systemPrompt } : {}),
          ...(temperature !== undefined ? { temperature } : {}),
          ...(maxTokens !== undefined ? { maxTokens } : {}),
          signal: controller.signal,
        });

        if (!mountedRef.current || abortRef.current !== controller) {
          return;
        }

        const assistantMessage = createMessage("assistant", response.text);
        commitMessages([...messagesRef.current, assistantMessage]);
        onMessageRef.current?.(assistantMessage);
      } catch (caught) {
        if (!mountedRef.current || abortRef.current !== controller) {
          return;
        }
        if (!controller.signal.aborted) {
          const normalized = normalizeError(caught);
          commitError(normalized);
          onErrorRef.current?.(normalized);
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
          commitLoading(false);
        }
      }
    },
    [client, systemPrompt, temperature, maxTokens, commitMessages, commitError, commitLoading],
  );

  const clearMessages = useCallback((): void => {
    const controller = abortRef.current;
    abortRef.current = null;
    controller?.abort();
    loadingRef.current = false;
    if (mountedRef.current) {
      setIsLoading(false);
      setError(null);
    }
    commitMessages([]);
  }, [commitMessages]);

  const cancel = useCallback((): void => {
    const controller = abortRef.current;
    if (!controller) {
      return;
    }
    abortRef.current = null;
    controller.abort();
    loadingRef.current = false;
    if (mountedRef.current) {
      setIsLoading(false);
    }
  }, []);

  return {
    messages,
    sendMessage,
    isLoading,
    error,
    clearMessages,
    cancel,
  };
}
