# promptbridge

The core PromptBridge SDK: a small TypeScript client that normalizes AI provider
requests, responses, validation, cancellation, and errors.

PromptBridge is a developer SDK, not a hosted AI service. Provider credentials
belong on your server, and your server calls the provider you configure.

## Installation

This package is developed in the PromptBridge monorepo and is not published to
npm by that repository. Inside the repository, `npm install` links it through
workspaces. To install it elsewhere, publish it to a registry you control or use a
packed tarball. After publishing:

```bash
npm install promptbridge
```

The OpenAI-compatible provider requires a server runtime with global `fetch` and
`AbortController` (Node.js 18+ or an equivalent server runtime). The SDK itself is
framework-agnostic and has no runtime dependencies.

## Quickstart

The mock provider is deterministic and needs no credentials.

```ts
import { createAIClient, createMockProvider } from "promptbridge";

const ai = createAIClient({ provider: createMockProvider() });

const response = await ai.generate({
  prompt: "Explain provider adapters in one sentence.",
});

console.log(response.text);
console.log(response.provider, response.model);
```

## `createAIClient()`

```ts
import { createAIClient, createMockProvider } from "promptbridge";

const ai = createAIClient({
  provider: createMockProvider(),
  defaultSystemPrompt: "You are a concise assistant.",
  defaultTemperature: 0.4,
  defaultMaxTokens: 256,
});
```

`AIClientConfig`:

| Option | Type | Required | Description |
| --- | --- | --- | --- |
| `provider` | `ProviderAdapter` | Yes | Adapter with a non-empty `name` and a `generate()` method. |
| `defaultSystemPrompt` | `string` | No | Non-empty system instruction used when a call omits `systemPrompt`. |
| `defaultTemperature` | `number` | No | Finite value between 0 and 2. |
| `defaultMaxTokens` | `number` | No | Positive integer. |

Invalid configuration throws `InvalidConfigurationError`. The returned
`AIClient` exposes:

```ts
interface AIClient {
  readonly provider: string;
  generate(options: GenerateOptions): Promise<GenerateResponse>;
}
```

`ai.provider` is the adapter's `name`.

## `generate()`

`generate()` accepts exactly one of `prompt` or `messages`.

### Prompt-based requests

```ts
const response = await ai.generate({
  prompt: "Summarize the CAP theorem.",
  systemPrompt: "You are terse.",
  temperature: 0.2,
  maxTokens: 200,
});
```

`prompt` must be a non-empty string.

### Structured message requests

```ts
const response = await ai.generate({
  messages: [
    { role: "system", content: "You are terse." },
    { role: "user", content: "Hello" },
    { role: "assistant", content: "Hi." },
    { role: "user", content: "Continue." },
  ],
});
```

Messages must be a non-empty array of objects with:

- `role`: `"system" | "user" | "assistant"`
- `content`: a non-empty string (whitespace-only is rejected)

Passing both `prompt` and `messages`, passing neither, or malformed messages
throws `InvalidPromptError` with code `INVALID_INPUT`.

### System prompts and defaults

`GenerateOptionsBase` provides `systemPrompt`, `temperature`, `maxTokens`, and
`signal` for both input shapes.

- Per-call options override client-level defaults.
- When resolved by a provider, `systemPrompt` becomes the first message, followed
  by the supplied conversation or the single user prompt.
- A `systemPrompt` must be a non-empty string when provided.
- `temperature` must be a finite number from 0 to 2.
- `maxTokens` must be a positive integer.

If you supply both `systemPrompt` and a `system` message, both are preserved in
the order above. Avoid that duplication unless your provider expects it.

### Response

```ts
interface GenerateResponse {
  text: string;
  provider: string;
  model: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}
```

The client validates the adapter response. `text` must be a string and `model`
must be a non-empty string. If the adapter omits `provider`, the adapter name is
used. Usage fields are kept only when they are non-negative finite numbers.

## `ProviderAdapter`

Implement this interface to target any backend:

```ts
import { createAIClient, type ProviderAdapter } from "promptbridge";

const provider: ProviderAdapter = {
  name: "my-gateway",
  async generate(options) {
    const response = await fetch("https://gateway.example.com/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options),
      signal: options.signal,
    });

    if (!response.ok) {
      throw new Error(`Gateway returned ${response.status}.`);
    }

    return (await response.json()) as {
      text: string;
      model: string;
      provider?: string;
      usage?: { promptTokens?: number; totalTokens?: number };
    };
  },
};

const ai = createAIClient({ provider });
```

Contract:

- `name` must be a non-empty string.
- `generate(options)` receives validated options with client defaults applied.
- It must resolve to `{ text, model }` (plus optional `provider` and `usage`).
- Throwing a `PromptBridgeError` preserves it. Other thrown errors are wrapped in
  `ProviderRequestError` and sanitized.

## Mock provider

```ts
import { createMockProvider } from "promptbridge";

const provider = createMockProvider({
  model: "mock-model",
  responseText: "Fixed reply",
  delayMs: 300,
  simulateError: new Error("boom"),
});
```

| Option | Type | Default | Notes |
| --- | --- | --- | --- |
| `model` | `string` | `"mock-model"` | Reported as `response.model`. |
| `responseText` | `string \| ((options: GenerateOptions) => string)` | Derived reply | Static text or a formatter. |
| `delayMs` | `number` | `0` | Non-negative finite delay in milliseconds. |
| `simulateError` | `Error` | none | Thrown when `generate()` runs. Useful for tests. |

By default the mock replies with `Mock response for: <last user message>`, falling
back to the last message when no user message exists. It reports estimated token
usage based on whitespace-separated words. Sampling options are accepted but do
not change mock output. An aborted `signal` rejects with `ProviderRequestError`.

## OpenAI-compatible provider

```ts
import { createOpenAICompatibleProvider } from "promptbridge";

const provider = createOpenAICompatibleProvider({
  apiKey: process.env.OPENAI_API_KEY!,
  model: "gpt-4o-mini",
});
```

| Option | Type | Required | Default | Notes |
| --- | --- | --- | --- | --- |
| `apiKey` | `string` | Yes | — | Sent as a Bearer token. Never use in browser code. |
| `model` | `string` | Yes | — | Model identifier sent to the provider. |
| `baseUrl` | `string` | No | `https://api.openai.com/v1` | Trusted server-side `http`/`https` URL. Never derive from user input (SSRF risk). |
| `fetch` | `typeof fetch` | No | global `fetch` | Custom fetch implementation. |
| `timeoutMs` | `number` | No | none | Positive timeout; aborts the request when exceeded. |
| `headers` | `Record<string, string>` | No | none | Extra request headers. A custom `Authorization` header is ignored. |
| `providerName` | `string` | No | `"openai-compatible"` | Reported in responses and errors. |

The adapter posts to `<baseUrl>/chat/completions` with:

- `model`
- `messages` (with `systemPrompt` prepended when present)
- `temperature` when provided
- `max_tokens` when `maxTokens` is provided

It reads the first choice's `message.content`, uses the response `model` when
available, and normalizes `usage.prompt_tokens`, `usage.completion_tokens`, and
`usage.total_tokens`.

Behavior on failure:

- Network errors become `ProviderRequestError` with code
  `PROVIDER_REQUEST_FAILED`.
- Timeouts become `ProviderRequestError` mentioning the timeout.
- Non-2xx responses become `ProviderRequestError` with `statusCode` and a
  sanitized upstream detail.
- Malformed JSON or unexpected response shapes become `ProviderResponseError`
  with code `PROVIDER_RESPONSE_PARSE_ERROR`.

## Cancellation

Pass an `AbortSignal` to cancel an in-flight request:

```ts
import { ProviderRequestError } from "promptbridge";

const controller = new AbortController();

const pending = ai.generate({
  prompt: "Write a long explanation.",
  signal: controller.signal,
});

controller.abort();

try {
  await pending;
} catch (error) {
  if (error instanceof ProviderRequestError) {
    console.error(error.code, error.message);
  }
}
```

The SDK surfaces cancellation as `ProviderRequestError` rather than a DOM
`AbortError`. Check `controller.signal.aborted` (or the error message) if your UI
needs to distinguish cancellation from a real provider failure.

## Errors

All SDK errors extend `PromptBridgeError` and expose a stable `code`, plus
optional `provider` and `statusCode` metadata and an optional sanitized `cause`.

| Class | `code` | Typical cause |
| --- | --- | --- |
| `InvalidConfigurationError` | `INVALID_CONFIGURATION` | Missing API key, invalid model, bad URL, invalid timeout. |
| `InvalidPromptError` | `INVALID_INPUT` | Missing/invalid `prompt` or `messages`, bad temperature or max tokens. |
| `ProviderRequestError` | `PROVIDER_REQUEST_FAILED` | Network failure, timeout, abort, non-2xx response. |
| `ProviderResponseError` | `PROVIDER_RESPONSE_PARSE_ERROR` | Invalid JSON or unexpected provider response shape. |

```ts
import { PromptBridgeError } from "promptbridge";

try {
  await ai.generate({ prompt: "Hello" });
} catch (error) {
  if (error instanceof PromptBridgeError) {
    console.error(error.code, error.provider, error.statusCode, error.message);
  }
}
```

Provider error messages are sanitized: the configured API key and common
credential patterns (such as Bearer tokens and `sk-` keys) are redacted before
errors reach your code.

See [`docs/error-handling.md`](../../docs/error-handling.md) for HTTP mapping and
UI guidance.

## TypeScript

The package ships ESM and CommonJS builds with declaration files. Public exports:

```ts
import {
  PROMPTBRIDGE_VERSION,
  createAIClient,
  createMockProvider,
  createOpenAICompatibleProvider,
  PromptBridgeError,
  InvalidConfigurationError,
  InvalidPromptError,
  ProviderRequestError,
  ProviderResponseError,
  type AIClient,
  type AIClientConfig,
  type AIMessage,
  type AIMessageRole,
  type GenerateOptions,
  type GenerateOptionsBase,
  type GenerateResponse,
  type MockProviderConfig,
  type OpenAICompatibleProviderConfig,
  type ProviderAdapter,
  type ProviderConfig,
  type TokenUsage,
  type PromptBridgeErrorCode,
  type PromptBridgeErrorOptions,
} from "promptbridge";
```

## Security

- Run provider-backed clients on the server.
- Never ship an API key to the browser.
- Authenticate and authorize your own endpoint; the SDK does not do this.
- Apply rate limits and request validation at your endpoint.

Read [`docs/security.md`](../../docs/security.md) and
[`docs/providers.md`](../../docs/providers.md) for details.
