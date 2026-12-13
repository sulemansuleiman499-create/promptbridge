# PromptBridge Playground

A Next.js App Router playground that demonstrates the real `promptbridge` and
`promptbridge-react` packages. It is a developer tool, not a generic chatbot, and
it is **not deployed** by this repository.

## What it shows

- `AIChat` from `promptbridge-react` driving the conversation UI.
- `promptbridge` Core running on the server inside a validated API route.
- Provider selection between the deterministic mock provider and an optional
  OpenAI-compatible provider.
- Example prompts that send through the SDK's `AIChatHandle` ref.
- Loading, error, stop, and clear-conversation states.
- Copyable code examples that match this implementation.

## Requirements

- Node.js **20.9+** (required by Next.js 16)
- npm with workspace support

## Install

From the repository root:

```bash
npm install
```

## Run the playground

```bash
npm run dev --workspace=apps/playground
```

The workspace `predev` script builds `packages/core` and `packages/react` first,
so the local packages resolve cleanly on a fresh checkout. Then open the URL
printed by Next.js, typically <http://localhost:3000>.

To build and run a production build:

```bash
npm run build --workspace=apps/playground
npm run start --workspace=apps/playground
```

## Mock mode (default)

The mock provider is selected by default and requires no API key or external
network access. Replies are deterministic and derived from the last user
message, which makes conversation handling easy to demonstrate.

## Optional real AI access

1. Copy the example environment file:

   ```bash
   cp .env.example .env.local
   ```

2. Set your key in `apps/playground/.env.local`:

   ```bash
   OPENAI_API_KEY=sk-...
   OPENAI_MODEL=gpt-4o-mini
   ```

3. Restart the dev server and choose **OpenAI-compatible** in the Provider panel.

If the key is missing, the route returns a safe `503` configuration error and
the UI displays it. The application still builds and the mock provider still
works without any environment variables.

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | No | Enables the OpenAI-compatible provider. Server-only. |
| `OPENAI_MODEL` | No | Model id; defaults to `gpt-4o-mini`. |

Never use `NEXT_PUBLIC_` for provider credentials.

## Security architecture

```mermaid
flowchart LR
  subgraph Browser
    UI["AIChat"]
    ADAPTER["browserClient.ts<br/>no credentials"]
  end

  subgraph NextServer["Next.js server"]
    ROUTE["POST /api/chat<br/>validation + limits"]
    CORE["promptbridge Core"]
    PROVIDER["mock or<br/>OpenAI-compatible"]
  end

  AI["AI provider"]

  UI --> ADAPTER -->|"fetch JSON"| ROUTE --> CORE --> PROVIDER --> AI
```

- The browser adapter (`app/lib/browserClient.ts`) holds no secrets and only
  posts to the local API route.
- `OPENAI_API_KEY` is read only inside `app/lib/chatServer.ts` on the server.
- The route validates JSON shape, provider id, roles, non-empty content, message
  count, per-message and total size, system prompt length, temperature, and max
  tokens.
- Responses are a consistent `{ error, code }` shape. Upstream provider details
  and credentials are never returned or logged.

The route has no authentication, authorization, rate limiting, or persistence.
Add those before exposing it publicly. See
[`docs/security.md`](../../docs/security.md).

## Request limits

The server handler enforces:

| Limit | Value |
| --- | --- |
| Request body | 64,000 characters |
| Messages | 30 |
| Characters per message | 4,000 |
| Total message characters | 24,000 |
| System prompt characters | 4,000 |
| `maxTokens` | 2,048 |

## How the local packages are used

Both packages are declared as workspace dependencies and resolved from the
monorepo:

- `app/lib/browserClient.ts` — `createAIClient` with a custom `ProviderAdapter`.
- `app/components/PlaygroundChat.tsx` — `AIChat`, `AIChatHandle`.
- `app/lib/chatServer.ts` — `createAIClient`, `createMockProvider`,
  `createOpenAICompatibleProvider`, and the PromptBridge error classes.
- `app/api/chat/route.ts` — thin App Router wrapper around the handler.

Because the packages publish `dist` artifacts, the workspace `build`, `dev`,
`test`, and `typecheck` scripts build Core and React first. `typecheck` also runs
`next typegen` so `.next/types` exists on a clean checkout.

## Structure

```text
apps/playground/
  app/
    api/chat/route.ts        # secure POST endpoint
    components/
      CodeBlock.tsx          # copyable code snippets
      PlaygroundChat.tsx     # provider selection + AIChat
    lib/
      browserClient.ts       # browser-safe endpoint adapter
      chatServer.ts          # validation, provider resolution, errors
      providers.ts           # shared provider ids
    globals.css              # playground theme (also themes AIChat)
    layout.tsx
    page.tsx
  tests/chatHandler.test.ts  # request/validation/error tests
  .env.example
  next.config.ts
  vitest.config.mts
```

## Tests and checks

```bash
npm run test --workspace=apps/playground
npm run typecheck --workspace=apps/playground
npm run build --workspace=apps/playground
```

Or from the repository root:

```bash
npm run test:playground
npm run typecheck:playground
npm run build:playground
npm run verify              # full build, typecheck, tests, playground, examples
```

## Limitations

- No streaming responses.
- Raw provider errors are intentionally hidden, so debugging real upstream
  failures may require server-side logs not included here.
- The demo route has no authentication, rate limiting, or persistence; add those
  before exposing it publicly.
- Only the mock and OpenAI-compatible providers are supported.

## Documentation

- [PromptBridge README](../../README.md)
- [Core SDK](../../packages/core/README.md)
- [React SDK](../../packages/react/README.md)
- [Architecture](../../docs/architecture.md)
- [Security](../../docs/security.md)
- [Next.js integration](../../docs/nextjs-integration.md)
