# PromptBridge

**One integration. Multiple AI possibilities.**

PromptBridge is a TypeScript-first SDK for adding AI chat to web applications
without coupling your code to a single provider. It normalizes requests,
responses, validation, cancellation, and errors behind one small interface.

PromptBridge is a **developer SDK**, not a hosted AI service. It does not proxy
your traffic, store conversations, or provide AI capacity. Your application calls
the provider directly from your own server.

- `promptbridge` — framework-agnostic core: client, provider adapters, message
  validation, normalized responses, and typed errors.
- `promptbridge-react` — optional React integration: the `AIChat` component and
  `useAIChat` hook.
- `apps/playground` — a local Next.js App Router demonstration of both packages.

## The problem

Applications that support more than one AI provider tend to duplicate the same
concerns: shaping prompts, parsing responses, normalizing token usage, handling
timeouts and aborts, and mapping provider failures into safe errors. When a new
provider is added, those concerns leak into application code.

PromptBridge keeps provider-specific behavior behind a `ProviderAdapter` and
gives the rest of your application a single `AIClient` API.

## Features

- One `generate()` API for single prompts and structured conversations.
- Pluggable provider adapters with a deterministic mock provider.
- An OpenAI-compatible adapter for any chat-completions endpoint.
- Input and configuration validation with typed error classes.
- Normalized responses, optional token usage, and provider/model metadata.
- `AbortSignal` cancellation and provider request timeouts.
- Error sanitization for provider failures.
- A React chat component and hook with loading, error, stop, and clear states.
- Optional framework-free CSS with stable class names and theme variables.
- A Next.js playground that keeps provider credentials on the server.

## Packages

| Package | Import name | Purpose | Runtime |
| --- | --- | --- | --- |
| Core SDK | `promptbridge` | Client, adapters, validation, errors | Any JS runtime; provider-dependent |
| React SDK | `promptbridge-react` | `AIChat`, `useAIChat`, `AIChatHandle` | Browser (client components) |
| Playground | `@promptbridge/playground` | Local Next.js demo app | Next.js 16 |

`promptbridge-react` has `react` >= 18 as a peer dependency and does not bundle
React.

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser"]
    UI["AIChat / useAIChat"]
    ADAPTER["Browser adapter<br/>no credentials"]
  end

  subgraph Server["Your application server"]
    ROUTE["POST /api/chat<br/>auth, validation, limits"]
    CLIENT["promptbridge<br/>createAIClient"]
    PROVIDER["ProviderAdapter<br/>mock or OpenAI-compatible"]
  end

  AI["AI provider"]

  UI --> ADAPTER -->|"JSON over HTTP"| ROUTE
  ROUTE --> CLIENT --> PROVIDER -->|"HTTPS"| AI
```

The browser never receives provider credentials. It calls your endpoint, your
endpoint runs the core SDK, and the core SDK calls the provider you configured.

The two packages are independent: Core has no React dependency, and React imports
only the public Core types and client.

## Requirements

- Node.js **20.9+** for the playground (required by Next.js 16).
- Node.js 18+ for the core SDK when using the OpenAI-compatible provider, because
  it relies on global `fetch` and `AbortController`.
- npm with workspace support for this repository.

## Installation

This repository is an npm workspace. Installing at the root links the local
packages automatically:

```bash
npm install
npm run build
```

The packages are not published to npm by this repository. To consume them in an
external application, publish them to a registry you control or install packed
tarballs:

```bash
npm pack --workspace=packages/core
npm pack --workspace=packages/react
npm install ./promptbridge-0.1.0.tgz ./promptbridge-react-0.1.0.tgz
```

The package names are `promptbridge` and `promptbridge-react`; imports use those
names regardless of how the packages were installed.

## Minimal example

The mock provider is deterministic, requires no credentials, and makes no network
requests. It is the fastest way to try the SDK.

```ts
import { createAIClient, createMockProvider } from "promptbridge";

const ai = createAIClient({ provider: createMockProvider() });

const response = await ai.generate({
  prompt: "Explain provider adapters in one sentence.",
});

console.log(response.text);
console.log(response.provider, response.model);
```

A runnable TypeScript version lives in
[`examples/core-minimal/index.ts`](examples/core-minimal/index.ts).

## Core SDK

### Prompt or structured messages

`generate()` accepts exactly one of `prompt` or `messages`:

```ts
import { createAIClient, createMockProvider } from "promptbridge";

const ai = createAIClient({ provider: createMockProvider() });

await ai.generate({ prompt: "Hello" });

await ai.generate({
  messages: [
    { role: "system", content: "You are terse." },
    { role: "user", content: "Hello" },
    { role: "assistant", content: "Hi." },
    { role: "user", content: "Continue." },
  ],
});
```

Messages use `{ role: "system" | "user" | "assistant", content: string }`.
Passing both inputs, passing neither, or supplying malformed messages throws
`InvalidPromptError`.

### Defaults and per-call overrides

```ts
const ai = createAIClient({
  provider: createMockProvider(),
  defaultSystemPrompt: "You are a concise assistant.",
  defaultTemperature: 0.4,
  defaultMaxTokens: 256,
});

await ai.generate({
  prompt: "Summarize the change.",
  temperature: 0.1,
});
```

Client-level defaults apply when the per-call option is omitted. Per-call values
win. `temperature` must be between 0 and 2, and `maxTokens` must be a positive
integer.

### Server-side provider

```ts
import { createAIClient, createOpenAICompatibleProvider } from "promptbridge";

const ai = createAIClient({
  provider: createOpenAICompatibleProvider({
    apiKey: process.env.OPENAI_API_KEY!,
    model: "gpt-4o-mini",
  }),
});

const response = await ai.generate({
  messages: [{ role: "user", content: "Explain optimistic locking." }],
});
```

`createOpenAICompatibleProvider` works with OpenAI and any endpoint that
implements the chat-completions response shape. It must run on the server.

### Cancellation

```ts
const controller = new AbortController();
const pending = ai.generate({
  prompt: "Write a long explanation.",
  signal: controller.signal,
});

controller.abort();
await pending.catch((error) => {
  // The SDK surfaces cancellation as ProviderRequestError.
});
```

See [`packages/core/README.md`](packages/core/README.md) for the complete API,
provider configuration, and error reference.

## React integration

`AIChat` is a client-side component. In a Next.js App Router project, render it
from a file marked `"use client"` and back its `AIClient` with a browser adapter
that calls your own server endpoint.

```tsx
// app/chat/chat.tsx
"use client";

import { createAIClient, type GenerateResponse, type ProviderAdapter } from "promptbridge";
import { AIChat } from "promptbridge-react";

const endpoint: ProviderAdapter = {
  name: "chat-endpoint",
  async generate(options) {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: options.messages }),
      signal: options.signal,
    });

    if (!response.ok) {
      throw new Error("The chat request failed.");
    }

    return (await response.json()) as GenerateResponse;
  },
};

const ai = createAIClient({ provider: endpoint });

export function Chat() {
  return <AIChat client={ai} title="PromptBridge" />;
}
```

Import `promptbridge-react/styles.css` once in `app/layout.tsx` to load the
optional default styles.

The matching server route holds `OPENAI_API_KEY`, validates the request, and calls
the core SDK. A complete Next.js route is documented in
[`docs/nextjs-integration.md`](docs/nextjs-integration.md) and implemented in
[`examples/nextjs-route/app/api/chat/route.ts`](examples/nextjs-route/app/api/chat/route.ts).

Use the `useAIChat` hook for custom interfaces, or the `AIChatHandle` ref for
example prompts and external controls. See
[`packages/react/README.md`](packages/react/README.md).

## Provider support

| Provider | Factory | Credentials | Where it runs |
| --- | --- | --- | --- |
| Mock | `createMockProvider` | None | Server, tests, or browser demos |
| OpenAI-compatible | `createOpenAICompatibleProvider` | API key | Server only |
| Custom | Implement `ProviderAdapter` | Depends on adapter | Wherever you run it |

Only the mock and OpenAI-compatible adapters are included. Additional providers
are intentionally out of scope for this version.

## Security

- Keep provider API keys on the server. Never build an OpenAI-compatible provider
  in browser code.
- Route browser requests through your own endpoint. The playground's
  `apps/playground/app/lib/browserClient.ts` is a minimal example.
- Authenticate and authorize callers before generating. PromptBridge does not
  provide authentication, authorization, billing, or access control.
- Apply rate limits and request size limits at your endpoint. The playground
  includes example limits, but they are not a complete abuse-prevention system.
- Validate and constrain user input, and return sanitized errors.
- Decide what conversation data, if any, you persist. PromptBridge does not store
  conversations.

Read [`docs/security.md`](docs/security.md) for the full checklist.

## Playground

The playground is a local Next.js 16 demonstration, not a deployed service.

```bash
npm install
npm run dev --workspace=apps/playground
```

Open the URL printed by Next.js, typically <http://localhost:3000>. The mock
provider works offline. To enable the OpenAI-compatible provider, copy
`apps/playground/.env.example` to `apps/playground/.env.local` and set
`OPENAI_API_KEY` (and optionally `OPENAI_MODEL`). The key is read only on the
server.

The workspace `predev` script builds Core and React first, so a fresh checkout
works without a separate build step. See
[`apps/playground/README.md`](apps/playground/README.md).

## Project structure

```text
promptbridge/
├── packages/
│   ├── core/                 # promptbridge core SDK
│   │   ├── src/
│   │   └── tests/
│   └── react/                # promptbridge-react component and hook
│       ├── src/
│       └── tests/
├── apps/
│   └── playground/           # Next.js App Router demo
│       ├── app/
│       └── tests/
├── docs/                     # architecture, security, provider, error, Next.js guides
├── examples/                 # minimal core, React, and Next.js route examples
├── README.md
└── package.json
```

## Documentation

- [Architecture](docs/architecture.md)
- [Security](docs/security.md)
- [Providers](docs/providers.md)
- [Error handling](docs/error-handling.md)
- [Next.js integration](docs/nextjs-integration.md)
- [Contributing](docs/contributing.md)
- [Core SDK README](packages/core/README.md)
- [React SDK README](packages/react/README.md)
- [Playground README](apps/playground/README.md)
- [Examples](examples/README.md)

## Development and testing

```bash
npm run build              # build Core, then React
npm run typecheck          # type-check Core, then React
npm test                   # build Core, then run Core and React tests
npm run test:playground    # run playground Vitest suite
npm run typecheck:playground
npm run build:playground
npm run typecheck:examples # build packages, then type-check examples/
npm run verify             # full build, typecheck, tests, playground, examples
```

Core and React are independent packages. Playground scripts run the workspace
`pre*` hooks, which build Core and React before type-checking or testing.

## Current limitations

- No streaming responses.
- No authentication, authorization, billing, rate limiting, or conversation
  persistence is built in.
- Only the mock and OpenAI-compatible providers are included.
- Provider errors are sanitized for safety, so diagnosing an upstream failure may
  require server-side logging that you add yourself.
- The playground is a local demonstration and has no production hardening.
- The packages are not published to npm by this repository.

## Contributing

See [`docs/contributing.md`](docs/contributing.md) for setup, scripts, code
conventions, and the review checklist. Do not commit secrets, and do not publish
packages as part of a normal contribution.

## License

MIT. See [`LICENSE`](LICENSE).
