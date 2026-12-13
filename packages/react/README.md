# promptbridge-react

React integration for the [PromptBridge](../core/README.md) SDK: a ready-made
`AIChat` component, a `useAIChat` hook, and an imperative handle for external
controls.

PromptBridge is a developer SDK, not a hosted AI service. This package renders UI
and manages conversation state; it does not provide credentials, authentication,
rate limiting, or persistence.

## Installation

This package is developed in the PromptBridge monorepo and is not published to
npm by that repository. Inside the repository, `npm install` links it through
workspaces. To install it elsewhere, publish it to a registry you control or use a
packed tarball. After publishing:

```bash
npm install promptbridge promptbridge-react
```

Requirements:

- `react` >= 18 (peer dependency; React 19 is used in this repository)
- `promptbridge` (the core SDK) for the `AIClient` types

## Quickstart (mock provider)

Use the component from a client component in Next.js, or from any browser React
entry point:

```tsx
"use client";

import { createAIClient, createMockProvider } from "promptbridge";
import { AIChat } from "promptbridge-react";
import "promptbridge-react/styles.css";

const ai = createAIClient({ provider: createMockProvider() });

export function Chat() {
  return <AIChat client={ai} />;
}
```

The mock provider needs no credentials and works offline. It is safe to construct
in browser code because it has no API key and makes no network requests.

## `AIChat` component

```tsx
<AIChat
  client={ai}
  title="Support"
  placeholder="Ask a question..."
  emptyStateText="No messages yet."
  systemPrompt="You are a concise support agent."
  temperature={0.4}
  maxTokens={400}
  onError={(error) => console.error(error)}
/>
```

`AIChat` renders:

- a semantic chat region with a heading,
- a message log with user and assistant bubbles,
- a multiline input with Enter to send and Shift+Enter for a newline,
- loading and error states,
- a stop button while generating,
- a clear-conversation button.

### Props

`AIChatProps` extends `UseAIChatOptions` and adds presentation options.

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `client` | `AIClient` | — | Required. |
| `systemPrompt` | `string` | — | Forwarded to the client on every request. |
| `temperature` | `number` | — | Forwarded to the client. |
| `maxTokens` | `number` | — | Forwarded to the client. |
| `initialMessages` | `readonly InitialChatMessage[]` | `[]` | Seeds the conversation. |
| `onError` | `(error: Error) => void` | — | Called when a request fails. |
| `onMessage` | `(message: ChatMessage) => void` | — | Called when an assistant reply is added. |
| `title` | `string` | `"AI Chat"` | Heading text and the region's accessible name. |
| `placeholder` | `string` | `"Type a message..."` | Input placeholder. |
| `sendLabel` | `string` | `"Send"` | Send button label. |
| `clearLabel` | `string` | `"Clear"` | Clear button label. |
| `stopLabel` | `string` | `"Stop"` | Stop button label. |
| `emptyStateText` | `string` | `"No messages yet. Start the conversation."` | Empty-state text. |
| `disabled` | `boolean` | `false` | Disables the input and submission. |
| `showClearButton` | `boolean` | `true` | Hides the clear button when `false`. |
| `className` | `string` | — | Added to the root `.pb-chat` element. |
| `style` | `CSSProperties` | — | Inline styles on the root element. |

Initial messages accept only `user` and `assistant` roles. Use `systemPrompt` for
system instructions. `initialMessages` seeds the initial state; changing the prop
after mount does not replace the conversation.

## Controlling `AIChat` from outside

`AIChat` forwards a ref with a small imperative handle, useful for example
prompts, toolbars, or keyboard shortcuts:

```tsx
"use client";

import { useRef } from "react";
import { AIChat, type AIChatHandle } from "promptbridge-react";
import { ai } from "./aiClient";

export function Chat() {
  const chatRef = useRef<AIChatHandle>(null);

  return (
    <>
      <button
        type="button"
        onClick={() => void chatRef.current?.sendMessage("Summarize the SDK.")}
      >
        Try a prompt
      </button>
      <AIChat ref={chatRef} client={ai} />
    </>
  );
}
```

`AIChatHandle` exposes:

- `sendMessage(content): Promise<void>` — same path as the built-in form.
- `clearMessages(): void` — aborts any request and resets the conversation.
- `cancel(): void` — aborts the current request and keeps history.
- `focusInput(): void` — moves focus to the message input.

## `useAIChat` hook

Use the hook to build a custom interface:

```tsx
"use client";

import { useAIChat } from "promptbridge-react";
import { ai } from "./aiClient";

export function CustomChat() {
  const {
    messages,
    sendMessage,
    isLoading,
    error,
    clearMessages,
    cancel,
  } = useAIChat({
    client: ai,
    systemPrompt: "Be concise.",
    onError: (err) => console.error(err),
  });

  return (
    <div>
      {messages.map((message) => (
        <p key={message.id}>
          <strong>{message.role}:</strong> {message.content}
        </p>
      ))}
      {isLoading && <p>Thinking…</p>}
      {error && <p role="alert">{error.message}</p>}
      <button onClick={() => void sendMessage("Hello")} disabled={isLoading}>
        Send
      </button>
      <button onClick={cancel} disabled={!isLoading}>
        Stop
      </button>
      <button onClick={clearMessages}>Clear</button>
    </div>
  );
}
```

`UseAIChatOptions`:

| Option | Type | Description |
| --- | --- | --- |
| `client` | `AIClient` | Required client used for generation. |
| `systemPrompt` | `string` | System instruction forwarded on each request. |
| `temperature` | `number` | Sampling temperature forwarded to the client. |
| `maxTokens` | `number` | Maximum tokens forwarded to the client. |
| `initialMessages` | `readonly InitialChatMessage[]` | Conversation seed. |
| `onError` | `(error: Error) => void` | Called after a request failure. |
| `onMessage` | `(message: ChatMessage) => void` | Called when an assistant message is added. |

`UseAIChatResult`:

- `messages: ChatMessage[]` — `{ id, role: "user" | "assistant", content, createdAt }`.
- `sendMessage(content): Promise<void>` — trims input, ignores empty input and
  overlapping submissions, and resolves on both success and failure.
- `isLoading: boolean` — a request is in flight.
- `error: Error | null` — the most recent failure. Failures do not add an
  assistant message and do not reject `sendMessage`.
- `clearMessages(): void` — aborts any request and resets the conversation.
- `cancel(): void` — aborts the current request and keeps history.

The hook aborts a pending request on unmount. Cancellation does not set `error`
and does not add a message.

## Initial messages

```tsx
const initialMessages = [
  { role: "assistant", content: "Welcome! What are you building?" },
] as const;

<AIChat client={ai} initialMessages={initialMessages} />;
```

Each entry needs `role` and `content`. IDs and timestamps are generated by the
hook.

## Loading, error, and cancellation states

- While loading, `AIChat` shows a status indicator and a stop button, and the send
  button is disabled.
- Failures appear in a `role="alert"` region and call `onError`.
- The stop button aborts the request. The aborted request does not add an error or
  a partial assistant message.
- Clear aborts any request and removes all messages.

## Styling

Styles are optional and framework-free:

```ts
import "promptbridge-react/styles.css";
```

In Next.js App Router projects, import the stylesheet in `app/layout.tsx` so it is
loaded globally. Without it, the component still works and remains accessible,
but renders unstyled.

Stable class names include `pb-chat`, `pb-chat__header`, `pb-chat__messages`,
`pb-chat__message--user`, `pb-chat__message--assistant`, `pb-chat__bubble`,
`pb-chat__input`, `pb-chat__button`, and `pb-chat__error`.

Theme with CSS custom properties on `.pb-chat`:

```css
.pb-chat {
  --pb-chat-font: system-ui, sans-serif;
  --pb-chat-border: #d6d9de;
  --pb-chat-bg: #ffffff;
  --pb-chat-surface: #f5f6f8;
  --pb-chat-text: #1b1f24;
  --pb-chat-muted: #5c6470;
  --pb-chat-accent: #2563eb;
  --pb-chat-accent-contrast: #ffffff;
  --pb-chat-user-bg: #2563eb;
  --pb-chat-user-text: #ffffff;
  --pb-chat-assistant-bg: #eceef2;
  --pb-chat-assistant-text: #1b1f24;
  --pb-chat-error-bg: #fdecec;
  --pb-chat-error-text: #a11616;
  --pb-chat-radius: 12px;
}
```

The root also accepts `className` and `style` for targeted overrides.

## Accessibility

`AIChat` provides:

- a `<section>` named by its `title` through `aria-label`,
- a visible heading and a labeled message input,
- a `role="log"` message region with `aria-live="polite"` and `aria-busy`,
- a `role="status"` loading indicator with screen-reader text,
- a `role="alert"` error region,
- keyboard support: Enter sends, Shift+Enter inserts a newline, and IME
  composition is respected,
- visible focus styles and disabled states from the optional stylesheet,
- reduced-motion handling for the loading spinner.

## Browser-safe client integration

There are two valid ways to use the SDK, and only one belongs in the browser.

### Direct provider on a trusted server

On a server (a route handler, server action, script, or server component's data
layer), you can create a provider directly:

```ts
import { createAIClient, createOpenAICompatibleProvider } from "promptbridge";

export const ai = createAIClient({
  provider: createOpenAICompatibleProvider({
    apiKey: process.env.OPENAI_API_KEY!,
    model: "gpt-4o-mini",
  }),
});
```

This is safe only where `process.env` is server-side.

### Browser adapter that calls your endpoint

In browser code, hold no credentials. Use a custom `ProviderAdapter` that calls
your own endpoint:

```ts
// lib/aiClient.ts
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
```

Your endpoint owns the real provider:

```ts
// app/api/chat/route.ts
import {
  createAIClient,
  createOpenAICompatibleProvider,
  InvalidConfigurationError,
  InvalidPromptError,
  PromptBridgeError,
  ProviderRequestError,
  type AIMessage,
} from "promptbridge";

export const runtime = "nodejs";

function getClient() {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new InvalidConfigurationError(
      "OPENAI_API_KEY is not configured on the server.",
    );
  }

  return createAIClient({
    provider: createOpenAICompatibleProvider({
      apiKey,
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
    }),
  });
}

export async function POST(request: Request) {
  // Authenticate, authorize, validate, and rate limit before generating.
  try {
    const payload: unknown = await request.json();
    if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
      throw new InvalidPromptError("Request body must be a JSON object.");
    }

    const messages = (payload as { messages?: unknown }).messages;
    if (!Array.isArray(messages) || messages.length === 0) {
      throw new InvalidPromptError("messages is required.");
    }

    const response = await getClient().generate({
      messages: messages as AIMessage[],
    });
    return Response.json(response);
  } catch (error) {
    if (error instanceof InvalidPromptError) {
      return Response.json(
        { error: error.message, code: "INVALID_REQUEST" },
        { status: 400 },
      );
    }

    if (error instanceof InvalidConfigurationError) {
      return Response.json(
        { error: "The AI provider is not configured.", code: "PROVIDER_NOT_CONFIGURED" },
        { status: 503 },
      );
    }

    if (
      error instanceof ProviderRequestError &&
      (error.statusCode === 401 || error.statusCode === 403)
    ) {
      return Response.json(
        { error: "The provider rejected the server credentials.", code: "PROVIDER_AUTH_FAILED" },
        { status: 502 },
      );
    }

    if (error instanceof PromptBridgeError) {
      return Response.json(
        { error: "The AI provider could not complete the request.", code: "PROVIDER_ERROR" },
        { status: 502 },
      );
    }

    return Response.json(
      { error: "Unable to generate a response.", code: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}
```

Then render it from a client component:

```tsx
// app/chat/chat.tsx
"use client";

import { AIChat } from "promptbridge-react";
import { ai } from "@/lib/aiClient";

export function Chat() {
  return <AIChat client={ai} title="PromptBridge Chat" />;
}
```

Never construct `createOpenAICompatibleProvider` with a real key in browser code,
and never expose provider keys through `NEXT_PUBLIC_` variables.

For a complete validated route, see
[`docs/nextjs-integration.md`](../../docs/nextjs-integration.md) and
[`examples/nextjs-route`](../../examples/nextjs-route/README.md).

## Limitations

- No streaming responses.
- No message persistence. State lives in the component or hook.
- No authentication, authorization, rate limiting, or billing.
- The component renders plain text; it does not parse Markdown or render HTML.

## Documentation

- [Core SDK](../core/README.md)
- [Architecture](../../docs/architecture.md)
- [Security](../../docs/security.md)
- [Providers](../../docs/providers.md)
- [Error handling](../../docs/error-handling.md)
- [Next.js integration](../../docs/nextjs-integration.md)
- [Examples](../../examples/README.md)
