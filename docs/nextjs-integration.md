# Next.js integration

This guide shows the intended Next.js App Router shape: a server route owns the
provider key, and a browser component talks to that route through a PromptBridge
`ProviderAdapter`.

The full working implementation is in the playground at
`apps/playground/`, and a compact reference is in
[`examples/nextjs-route`](../examples/nextjs-route/README.md).

## File layout

```text
app/
  api/chat/route.ts      # server-only provider + validation
  chat/page.tsx          # server page that renders the client component
  chat/chat.tsx          # "use client" component using AIChat
  layout.tsx             # imports global CSS
lib/
  aiClient.ts            # browser-safe adapter -> /api/chat
.env.local               # OPENAI_API_KEY (never commit)
```

## Environment variables

```bash
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o-mini
```

- Use server-only variables. Do not prefix provider keys with `NEXT_PUBLIC_`.
- The app should build and run without a key; return a clear 503 when the
  provider is requested without configuration.
- Read the key inside the route or a server-only module, not at module scope in a
  browser file.

## 1. Import the stylesheet in the root layout

```tsx
// app/layout.tsx
import type { ReactNode } from "react";
import "promptbridge-react/styles.css";
import "./globals.css";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

## 2. Add the server route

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
  type AIMessageRole,
} from "promptbridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 64_000;
const MAX_MESSAGES = 30;
const MAX_MESSAGE_CHARS = 4_000;
const MAX_SYSTEM_PROMPT_CHARS = 4_000;
const MAX_TOKENS_LIMIT = 2_048;

const VALID_ROLES: ReadonlySet<AIMessageRole> = new Set([
  "system",
  "user",
  "assistant",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMessages(value: unknown): AIMessage[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_MESSAGES) {
    throw new InvalidPromptError(
      `messages must be a non-empty array of at most ${MAX_MESSAGES} items.`,
    );
  }

  return value.map((item, index) => {
    if (!isRecord(item)) {
      throw new InvalidPromptError(`messages[${index}] must be an object.`);
    }

    const role = item.role;
    if (typeof role !== "string" || !VALID_ROLES.has(role as AIMessageRole)) {
      throw new InvalidPromptError(
        `messages[${index}].role must be "system", "user", or "assistant".`,
      );
    }

    const content = item.content;
    if (
      typeof content !== "string" ||
      content.trim().length === 0 ||
      content.length > MAX_MESSAGE_CHARS
    ) {
      throw new InvalidPromptError(`messages[${index}].content is invalid.`);
    }

    return { role: role as AIMessageRole, content };
  });
}

function parseOptionalOptions(body: Record<string, unknown>) {
  const options: {
    systemPrompt?: string;
    temperature?: number;
    maxTokens?: number;
  } = {};

  if (body.systemPrompt !== undefined) {
    if (
      typeof body.systemPrompt !== "string" ||
      body.systemPrompt.trim().length === 0 ||
      body.systemPrompt.length > MAX_SYSTEM_PROMPT_CHARS
    ) {
      throw new InvalidPromptError("systemPrompt is invalid.");
    }
    options.systemPrompt = body.systemPrompt;
  }

  if (body.temperature !== undefined) {
    if (
      typeof body.temperature !== "number" ||
      !Number.isFinite(body.temperature) ||
      body.temperature < 0 ||
      body.temperature > 2
    ) {
      throw new InvalidPromptError("temperature must be between 0 and 2.");
    }
    options.temperature = body.temperature;
  }

  if (body.maxTokens !== undefined) {
    if (
      typeof body.maxTokens !== "number" ||
      !Number.isInteger(body.maxTokens) ||
      body.maxTokens <= 0 ||
      body.maxTokens > MAX_TOKENS_LIMIT
    ) {
      throw new InvalidPromptError("maxTokens is invalid.");
    }
    options.maxTokens = body.maxTokens;
  }

  return options;
}

function getClient() {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new InvalidConfigurationError(
      "OPENAI_API_KEY is not configured on the server.",
    );
  }

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  return createAIClient({
    provider: createOpenAICompatibleProvider({
      apiKey,
      model,
      timeoutMs: 30_000,
    }),
  });
}

function json(status: number, body: unknown): Response {
  return Response.json(body, { status });
}

export async function POST(request: Request): Promise<Response> {
  // Authenticate, authorize, and rate limit the caller here.

  let raw: string;
  try {
    raw = await request.text();
  } catch {
    return json(400, { error: "Unable to read request body.", code: "INVALID_REQUEST" });
  }

  if (raw.length > MAX_BODY_CHARS) {
    return json(413, {
      error: `Request body exceeds ${MAX_BODY_CHARS} characters.`,
      code: "INVALID_REQUEST",
    });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: "Request body must be valid JSON.", code: "INVALID_REQUEST" });
  }

  try {
    if (!isRecord(body)) {
      throw new InvalidPromptError("Request body must be a JSON object.");
    }

    const messages = parseMessages(body.messages);
    const options = parseOptionalOptions(body);
    const response = await getClient().generate({ messages, ...options });
    return json(200, response);
  } catch (error) {
    if (error instanceof InvalidPromptError) {
      return json(400, { error: error.message, code: "INVALID_REQUEST" });
    }

    if (error instanceof InvalidConfigurationError) {
      return json(503, {
        error: "The AI provider is not configured on the server.",
        code: "PROVIDER_NOT_CONFIGURED",
      });
    }

    if (
      error instanceof ProviderRequestError &&
      (error.statusCode === 401 || error.statusCode === 403)
    ) {
      return json(502, {
        error: "The server's AI provider credentials were rejected.",
        code: "PROVIDER_AUTH_FAILED",
      });
    }

    if (error instanceof PromptBridgeError) {
      return json(502, {
        error: "The AI provider could not complete the request.",
        code: "PROVIDER_ERROR",
      });
    }

    return json(500, {
      error: "Unable to generate a response.",
      code: "INTERNAL_ERROR",
    });
  }
}
```

Notes:

- Creating the client lazily keeps missing configuration from crashing the module
  at import time. A missing key produces a safe 503.
- `runtime = "nodejs"` matches the example. If you change the runtime, verify your
  provider and environment access still work.
- The route intentionally returns safe messages. Do not add upstream bodies or
  stack traces.
- Add authentication, authorization, and rate limiting before generating. The
  comment is a reminder, not an implementation.

## 3. Add the browser-safe adapter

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

This module contains no credentials. It is safe to import from client code.

## 4. Render the chat

```tsx
// app/chat/chat.tsx
"use client";

import { AIChat } from "promptbridge-react";
import { ai } from "@/lib/aiClient";

export function Chat() {
  return <AIChat client={ai} title="PromptBridge Chat" />;
}
```

```tsx
// app/chat/page.tsx
import { Chat } from "./chat";

export default function ChatPage() {
  return <Chat />;
}
```

The page can stay a server component because the interactive component is marked
`"use client"`.

## Using the hook instead

```tsx
"use client";

import { useAIChat } from "promptbridge-react";
import { ai } from "@/lib/aiClient";

export function CustomChat() {
  const { messages, sendMessage, isLoading, error, cancel, clearMessages } =
    useAIChat({ client: ai });

  return (
    <div>
      {messages.map((message) => (
        <p key={message.id}>{message.content}</p>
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

## Testing the route

The route handler is ordinary TypeScript. You can test it with a `Request` object
and a mocked client, as the playground does in
`apps/playground/tests/chatHandler.test.ts`. For a full app, decide whether to mock
the provider adapter or the network boundary.

## Common pitfalls

- **Importing the provider in a client module.** Never call
  `createOpenAICompatibleProvider` with a real key in browser code.
- **Crashing at import time.** Construct provider clients lazily so a missing key
  becomes a 503 instead of a module-load failure.
- **Using `NEXT_PUBLIC_` for secrets.** Provider keys must stay server-side.
- **Forgetting `"use client"`.** `AIChat` and `useAIChat` use hooks and must be
  rendered from a client component.
- **Importing global CSS in the wrong place.** Put
  `promptbridge-react/styles.css` in `app/layout.tsx`.
- **Trusting client input.** Enforce your own size, field, and authorization
  rules before calling the provider.
- **Returning raw provider errors.** Map to safe codes and messages.

## Related reading

- [React SDK README](../packages/react/README.md)
- [Security](security.md)
- [Error handling](error-handling.md)
- [Providers](providers.md)
- [Playground README](../apps/playground/README.md)
