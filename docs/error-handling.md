# Error handling

PromptBridge uses one typed error hierarchy so applications can distinguish bad
configuration, bad input, provider request failures, and malformed provider
responses.

## Error hierarchy

All SDK errors extend `PromptBridgeError`:

```ts
class PromptBridgeError extends Error {
  readonly code: PromptBridgeErrorCode;
  readonly provider?: string;
  readonly statusCode?: number;
}
```

| Class | `code` | Thrown when |
| --- | --- | --- |
| `InvalidConfigurationError` | `INVALID_CONFIGURATION` | Client or provider configuration is missing or invalid. |
| `InvalidPromptError` | `INVALID_INPUT` | `generate()` input or message options fail validation. |
| `ProviderRequestError` | `PROVIDER_REQUEST_FAILED` | A provider request fails: network, timeout, abort, or non-2xx. |
| `ProviderResponseError` | `PROVIDER_RESPONSE_PARSE_ERROR` | A provider response is malformed or unusable. |

`PromptBridgeErrorCode` is the union of those four string codes.

## Metadata

- `provider` identifies the adapter involved, when known.
- `statusCode` is the upstream HTTP status for provider request/response errors,
  when available.
- `cause` may contain a sanitized underlying error.

Do not assume every error has `provider` or `statusCode`.

## Configuration errors

Typical causes:

- missing or empty `apiKey`
- missing or empty `model`
- invalid `baseUrl` (not `http`/`https`, or not a URL)
- non-string or invalid headers
- invalid `timeoutMs`
- invalid mock `delayMs`, `responseText`, or `simulateError`
- an invalid `ProviderAdapter` passed to `createAIClient`

Configuration errors usually indicate a deployment or wiring problem. Log them
server-side and fail closed. Do not return configuration details to the client.

## Input errors

`InvalidPromptError` covers:

- both `prompt` and `messages`
- neither `prompt` nor `messages`
- an empty or whitespace-only prompt
- an empty message array
- an unknown role
- missing, empty, or non-string content
- `systemPrompt` that is not a non-empty string
- `temperature` outside 0–2
- `maxTokens` that is not a positive integer
- an invalid `AbortSignal`

These are client/input problems. Return a 400-style response with a safe message.

## Provider errors

`ProviderRequestError` covers:

- network failures
- provider timeouts
- aborted requests
- non-2xx HTTP responses
- errors thrown by a custom provider that are not already PromptBridge errors

For HTTP failures, `statusCode` is set when the provider reports one. The adapter
may include a sanitized upstream detail, truncated to a safe length.

`ProviderResponseError` covers:

- invalid JSON from the provider
- a response without a non-empty `choices` array
- a choice without a valid `message`
- missing string `content`
- a client-level response that lacks `text` or a non-empty `model`

Provider errors are server-side failures. Map them to a safe 502-style response
and log a request identifier plus the error code, not the raw upstream body.

## Handling errors in the core SDK

```ts
import {
  PromptBridgeError,
  InvalidPromptError,
  ProviderRequestError,
} from "promptbridge";

try {
  const response = await ai.generate({ prompt: "Hello" });
  return response.text;
} catch (error) {
  if (error instanceof InvalidPromptError) {
    return "Please check your input.";
  }

  if (error instanceof ProviderRequestError && error.statusCode === 401) {
    return "The server's AI credentials were rejected.";
  }

  if (error instanceof PromptBridgeError) {
    console.error("PromptBridge error", error.code, error.provider);
    return "The AI service is unavailable.";
  }

  console.error("Unexpected error", error);
  return "Something went wrong.";
}
```

## HTTP mapping

The playground maps SDK errors to a small response contract:

| Situation | Status | Code |
| --- | --- | --- |
| Invalid body, provider id, messages, or options | 400 | `INVALID_REQUEST` |
| Missing server provider configuration | 503 | `PROVIDER_NOT_CONFIGURED` |
| Provider returned 401/403 | 502 | `PROVIDER_AUTH_FAILED` |
| Provider request or response failure | 502 | `PROVIDER_ERROR` |
| Unexpected server failure | 500 | `INTERNAL_ERROR` |

Response body:

```json
{
  "error": "A safe message for the client.",
  "code": "PROVIDER_ERROR"
}
```

Do not include stack traces, upstream response bodies, or secrets.

## Cancellation

Aborting a request surfaces as `ProviderRequestError`; the SDK does not throw a
DOM `AbortError`. In UI code:

```ts
const controller = new AbortController();
const pending = ai.generate({ prompt, signal: controller.signal });

controller.abort();

try {
  await pending;
} catch (error) {
  if (error instanceof ProviderRequestError && controller.signal.aborted) {
    // The user or component cancelled the request.
    return;
  }
  throw error;
}
```

The React hook handles this internally: cancelling does not set `error`.

## Errors in `promptbridge-react`

`useAIChat` and `AIChat`:

- normalize thrown values into `Error` instances,
- store the latest failure in `error`,
- call `onError` when a request fails,
- do not add an assistant message for a failed request,
- do not reject `sendMessage`.

```tsx
<AIChat
  client={ai}
  onError={(error) => {
    // Report to your app's telemetry without including prompts or secrets
    // unless your policy allows it.
  }}
/>
```

Do not display raw provider errors to end users.

## Retries and fallbacks

The SDK does not retry requests or fall back to another provider. If you add
retries:

- retry only transient failures,
- use bounded exponential backoff with jitter,
- respect `429` and `Retry-After`,
- avoid retrying non-idempotent or already-aborted requests,
- never retry authentication/configuration failures without fixing them,
- account for duplicate cost and side effects.

## Logging guidance

Safe to log:

- error class and code
- provider name
- HTTP status
- request id or correlation id
- latency and token usage (if your policy allows)

Avoid logging:

- API keys or authorization headers
- full request bodies or prompts by default
- raw upstream error bodies
- personal or regulated data

## Related reading

- [Security](security.md)
- [Providers](providers.md)
- [Core SDK README](../packages/core/README.md)
- [React SDK README](../packages/react/README.md)
