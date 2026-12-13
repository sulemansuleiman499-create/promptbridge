"use client";

import { useRef } from "react";
import { AIChat, type AIChatHandle } from "promptbridge-react";
import { ai } from "./aiClient";

const EXAMPLE_PROMPT = "Explain PromptBridge's provider adapter pattern.";

export function Chat() {
  const chatRef = useRef<AIChatHandle>(null);

  return (
    <div>
      <button
        type="button"
        onClick={() => void chatRef.current?.sendMessage(EXAMPLE_PROMPT)}
      >
        Try an example prompt
      </button>

      <AIChat
        ref={chatRef}
        client={ai}
        title="PromptBridge Chat"
        systemPrompt="You are a concise assistant."
        emptyStateText="Ask a question to get started."
      />
    </div>
  );
}
