"use client";

import {
  createAIClient,
  type AIClient,
  type GenerateResponse,
  type ProviderAdapter,
} from "promptbridge";
import type { PlaygroundProvider } from "./providers";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readErrorMessage(payload: unknown, status: number): string {
  if (isRecord(payload) && typeof payload.error === "string") {
    return payload.error;
  }
  return `Chat request failed with status ${status}.`;
}

/**
 * Creates a browser-safe PromptBridge client.
 *
 * The client holds no provider credentials: it posts to the playground's own
 * `/api/chat` route, where the real provider is configured on the server.
 */
export function createBrowserAIClient(provider: PlaygroundProvider): AIClient {
  const adapter: ProviderAdapter = {
    name: `playground-${provider}`,
    async generate(options) {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          messages: options.messages,
          systemPrompt: options.systemPrompt,
          temperature: options.temperature,
          maxTokens: options.maxTokens,
        }),
        signal: options.signal,
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        throw new Error(readErrorMessage(payload, response.status));
      }

      return payload as GenerateResponse;
    },
  };

  return createAIClient({ provider: adapter });
}
