"use client";

import {
  createAIClient,
  type GenerateResponse,
  type ProviderAdapter,
} from "promptbridge";

function readErrorMessage(payload: unknown, status: number): string {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
    const error = (payload as Record<string, unknown>).error;
    if (typeof error === "string") {
      return error;
    }
  }
  return `Chat request failed with status ${status}.`;
}

const endpoint: ProviderAdapter = {
  name: "chat-endpoint",
  async generate(options) {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: options.messages,
        systemPrompt: options.systemPrompt,
        temperature: options.temperature,
        maxTokens: options.maxTokens,
      }),
      signal: options.signal,
    });

    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(readErrorMessage(payload, response.status));
    }

    return payload as GenerateResponse;
  },
};

export const ai = createAIClient({ provider: endpoint });
