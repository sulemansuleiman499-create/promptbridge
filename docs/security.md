# Security

PromptBridge is a developer SDK. It helps keep provider calls on your server, but
it does not provide application security controls. This guide describes the
boundary and the work your application still owns.

## Security model in one sentence

Browser code calls **your** endpoint; your endpoint authenticates and validates the
caller, applies limits, and then uses PromptBridge with provider credentials that
exist only on the server.

```mermaid
flowchart LR
  B["Browser<br/>no credentials"]
  S["Your server<br/>auth, validation, limits"]
  P["Provider API<br/>server-side key"]

  B -->|"request"| S -->|"HTTPS + key"| P
```

## Server-side API key management

- Store provider keys in server-only configuration or a secret manager.
- Read them from environment variables in server code, for example
  `process.env.OPENAI_API_KEY`.
- Never use `NEXT_PUBLIC_` prefixes for provider credentials.
- Never pass a key into a React component, browser adapter, URL, query string, or
  client bundle.
- Do not log request headers, full error objects, or configuration objects that
  may contain keys.

The SDK reads the key only when you construct the provider. In the playground,
construction happens inside `apps/playground/app/lib/chatServer.ts`, which is
server-only code.

## Outbound requests and SSRF

`createOpenAICompatibleProvider({ baseUrl })` makes a server-side request to
whatever host you configure. Keep `baseUrl` in trusted server configuration and
never derive it from request input, user profiles, or tenant settings without an
allowlist. A user-controlled base URL lets an attacker make your server call
internal services, which is server-side request forgery (SSRF). The provider
validates the URL protocol but does not block private, loopback, or link-local
addresses. Prefer HTTPS and restrict outbound network egress where possible.

## Browser/server separation

| Place | Allowed | Not allowed |
| --- | --- | --- |
| Browser React code | `AIChat`, `useAIChat`, a browser-safe `ProviderAdapter` that calls your endpoint | `createOpenAICompatibleProvider` with a real key, raw provider calls with credentials |
| Server route or script | `createAIClient`, mock or OpenAI-compatible providers, environment secrets | Sending the key back to the client |
| Shared modules | Types and constants | Secrets |

The playground's `app/lib/browserClient.ts` is a browser-safe adapter. Its
`generate()` method posts JSON to `/api/chat` and never reads a key. The server
route resolves the real provider.

`promptbridge-react` does not read environment variables or create providers. It
uses whatever `AIClient` you pass in.

## Authentication and authorization

PromptBridge does **not** authenticate users or authorize access to models,
conversations, or data.

Your endpoint must:

- Identify the caller using your existing session, token, or service
  authentication.
- Reject unauthenticated requests before parsing or generating.
- Authorize the action (for example, whether this user or tenant may use AI
  features or a specific model).
- Scope any retrieved data to the caller's tenant or account.
- Avoid trusting client-supplied fields such as a user id, tenant id, model, or
  system prompt without server-side checks.

The playground route intentionally has no authentication so it can be run locally.
Do not copy that omission into a public deployment.

## Rate limiting and abuse prevention

PromptBridge does **not** rate limit requests. Provider costs and abuse risk are
your responsibility.

Apply limits at the edge or in the route handler:

- per user, per IP, and per tenant request rates
- burst and concurrency limits
- daily or monthly token or spend budgets
- maximum request body and message sizes
- maximum message count and conversation length
- timeouts on provider calls

A `429` response and a retry policy are application decisions. The playground
enforces input-size limits but is not a rate limiter.

## Request validation

Validate before calling the provider:

- Require a known input shape and reject unknown providers.
- Accept only `system`, `user`, and `assistant` roles.
- Reject empty or whitespace-only content.
- Enforce per-message, total-conversation, and body-size caps.
- Validate `temperature` (0–2) and `maxTokens` (positive integer and within your
  own budget).
- Treat all client input as untrusted, including `systemPrompt`.
- Validate authorization before generation, not after.

The core SDK validates prompt and message structure, but it does not know your
application's size limits, tenancy rules, or content policy. The playground's
`apps/playground/app/lib/chatServer.ts` shows one set of limits:

| Limit | Value |
| --- | --- |
| Request body | 64,000 characters |
| Messages | 30 |
| Per message | 4,000 characters |
| Total messages | 24,000 characters |
| System prompt | 4,000 characters |
| `maxTokens` | 2,048 |

These are examples, not a complete abuse-prevention design.

## Error sanitization

Provider error messages can contain upstream details or credentials. The SDK:

- redacts the configured API key,
- redacts common patterns such as Bearer tokens and `sk-` keys,
- truncates upstream HTTP error details,
- exposes stable error classes and codes instead of raw responses.

Your endpoint should still return a small, safe error body. The playground maps
failures to `{ error, code }`:

| Code | HTTP status | Meaning |
| --- | --- | --- |
| `INVALID_REQUEST` | 400 | The request body or input failed validation. |
| `PROVIDER_NOT_CONFIGURED` | 503 | The server is missing provider configuration. |
| `PROVIDER_AUTH_FAILED` | 502 | The provider rejected the server's credentials. |
| `PROVIDER_ERROR` | 502 | The provider failed or returned an unusable response. |
| `INTERNAL_ERROR` | 500 | An unexpected server error occurred. |

Do not include stack traces, upstream response bodies, or secret values in
production responses. Log safe identifiers (request id, provider name, error code)
rather than credentials or full prompts unless your privacy policy allows it.

## Data handling and persistence limits

PromptBridge does **not** store conversations, prompts, responses, or usage data.
Everything lives in memory for the duration of the call or the React component's
state.

Your application decides:

- whether to persist conversations, and for how long
- whether to log prompts or responses, and under what retention policy
- how to handle personal, regulated, or confidential data
- whether the provider retains data under its own terms
- how to support deletion, export, and access requests
- whether to redact data before sending it to a provider

The React hook keeps messages in component state only. Refreshing the page clears
them unless you implement persistence.

## Deployment checklist

- Provider keys are server-only.
- The endpoint authenticates and authorizes callers.
- Request size, message count, and token limits are enforced.
- Rate limits and spend budgets exist.
- Errors are sanitized before returning to the client.
- Logs do not contain secrets or unapproved conversation data.
- Data retention and provider terms are reviewed.
- The playground route is not exposed publicly without hardening.

## Related reading

- [Next.js integration](nextjs-integration.md)
- [Error handling](error-handling.md)
- [Architecture](architecture.md)
- [Playground security notes](../apps/playground/README.md#security-architecture)
