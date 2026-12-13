# Providers

A provider is an object that implements `ProviderAdapter` and turns validated
`GenerateOptions` into a normalized `GenerateResponse`. The core client owns
defaults, validation, and response normalization; the provider owns the
provider-specific request.

```ts
interface ProviderAdapter {
  readonly name: string;
  generate(options: GenerateOptions): Promise<GenerateResponse>;
}
```

`name` must be a non-empty string. It is used as `ai.provider` and as the fallback
`response.provider`.

## Included providers

| Provider | Factory | Credentials | Network | Use |
| --- | --- | --- | --- | --- |
| Mock | `createMockProvider` | None | None | Development, tests, offline demos |
| OpenAI-compatible | `createOpenAICompatibleProvider` | API key | Yes | Server-side real generation |

No other providers are included in this version.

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
| `model` | `string` | `"mock-model"` | Reported in responses. |
| `responseText` | `string \| ((options: GenerateOptions) => string)` | Derived reply | Static text or formatter. |
| `delayMs` | `number` | `0` | Non-negative finite delay. |
| `simulateError` | `Error` | none | Thrown by `generate()`. |

Behavior:

- Default reply: `Mock response for: <last user message>`.
- If no user message exists, the last message is used.
- Token usage is an estimate based on whitespace-separated words.
- `temperature` and `maxTokens` are accepted but do not change mock output.
- An aborted `signal` rejects with `ProviderRequestError`.
- `simulateError` is useful for testing failure paths.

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
| `apiKey` | `string` | Yes | — | Bearer token. Server-only. |
| `model` | `string` | Yes | — | Model identifier. |
| `baseUrl` | `string` | No | `https://api.openai.com/v1` | Trusted server-side URL; must be `http` or `https`. Never derive from user input. |
| `fetch` | `typeof fetch` | No | global `fetch` | Custom fetch implementation. |
| `timeoutMs` | `number` | No | none | Positive timeout in milliseconds. |
| `headers` | `Record<string, string>` | No | none | Extra headers; a custom `Authorization` is ignored. |
| `providerName` | `string` | No | `"openai-compatible"` | Reported in responses and errors. |

### Request shape

The adapter posts to:

```text
POST <baseUrl>/chat/completions
```

with a JSON body containing:

- `model`
- `messages` (the resolved conversation, with `systemPrompt` prepended)
- `temperature` when supplied
- `max_tokens` when `maxTokens` is supplied

### Response parsing

The adapter reads the first choice's `message.content`, uses the response `model`
when present, and maps `usage.prompt_tokens`, `usage.completion_tokens`, and
`usage.total_tokens` into normalized `TokenUsage`.

### Failure behavior

| Situation | Result |
| --- | --- |
| Network failure | `ProviderRequestError`, code `PROVIDER_REQUEST_FAILED` |
| Timeout | `ProviderRequestError` mentioning the timeout |
| Aborted signal | `ProviderRequestError` mentioning abort |
| Non-2xx response | `ProviderRequestError` with `statusCode` and sanitized detail |
| Invalid JSON | `ProviderResponseError`, code `PROVIDER_RESPONSE_PARSE_ERROR` |
| Missing choices or content | `ProviderResponseError` |

The provider uses the configured key for redaction when building error messages.

## Custom providers

Implement `ProviderAdapter` to call an internal gateway, another vendor, or your
own server:

```ts
import { createAIClient, type ProviderAdapter } from "promptbridge";

const provider: ProviderAdapter = {
  name: "internal-gateway",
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

    const payload = (await response.json()) as {
      text: string;
      model: string;
      provider?: string;
      usage?: { promptTokens?: number; totalTokens?: number };
    };

    return payload;
  },
};

const ai = createAIClient({ provider });
```

Rules:

- Return `{ text, model }`; `text` must be a string and `model` must be
  non-empty.
- `provider` is optional; the adapter name is used as the fallback.
- `usage` is optional; keep only non-negative finite numbers.
- Pass `options.signal` to your own network call if it supports cancellation.
- Throw a `PromptBridgeError` subclass if you want a specific code. Other errors
  are wrapped in `ProviderRequestError` by the client.

## Browser adapters

A browser adapter is still a `ProviderAdapter`, but it should call an application
endpoint instead of a provider:

```ts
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
      throw new Error("Chat request failed.");
    }

    return response.json();
  },
};
```

The endpoint runs the real provider with server-only credentials. See
[Next.js integration](nextjs-integration.md).

## Cancellation and timeouts

- The client passes `options.signal` through to the provider.
- The mock provider rejects promptly when aborted.
- The OpenAI-compatible provider aborts its internal fetch and maps the abort to
  `ProviderRequestError`.
- `timeoutMs` creates a provider-side timeout independent of the caller's signal.
- The SDK surfaces cancellation as an error, not as a special return value. Check
  `signal.aborted` if your UI needs to treat cancellation differently.

## Compatibility notes

- Only the chat-completions request/response shape is supported.
- Responses must contain at least one choice with `message.content` as a string.
- Tool calls, multimodal content, streaming, and provider-specific extensions are
  not modeled.
- The provider does not retry requests or fall back to another provider.

## Security

- OpenAI-compatible providers must run on the server.
- Never place `apiKey` in browser code or a client bundle.
- Apply authentication, authorization, rate limits, and input limits in your
  application endpoint.
- Review [`security.md`](security.md) before exposing a provider to users.

### Configurable `baseUrl` and SSRF

`baseUrl` lets you target OpenAI-compatible gateways and self-hosted models.
Treat it as trusted server configuration: never pass a user-supplied URL into
`baseUrl`. A client-controlled base URL would let an attacker direct server-side
requests to internal services, which is server-side request forgery (SSRF). If
you must support multiple endpoints, choose from an allowlisted set of hosts and
scope the API key accordingly. Prefer `https`, and restrict outbound network
egress where possible. This SDK does not validate or block private, loopback, or
link-local addresses.

## Related reading

- [Core SDK README](../packages/core/README.md)
- [Error handling](error-handling.md)
- [Architecture](architecture.md)
- [Examples](../examples/README.md)
