# Next.js server route example

A validated App Router `POST` handler that keeps the provider key on the server
and returns a stable error contract. It is the server half of the
[React integration example](../react-integration/README.md).

## Use it

1. Copy `app/api/chat/route.ts` into your Next.js App Router project.
2. Set server-only environment variables in `.env.local`:

   ```bash
   OPENAI_API_KEY=sk-...
   OPENAI_MODEL=gpt-4o-mini
   ```

3. Copy the browser adapter and component from
   [`../react-integration`](../react-integration/README.md).
4. Run `npm run dev` and send a message.

The app builds and runs without `OPENAI_API_KEY`; requesting the provider
without a key returns `503` with code `PROVIDER_NOT_CONFIGURED`.

## What it validates

- request body is JSON and within 64,000 characters
- `messages` is a non-empty array of at most 30 items
- roles are `system`, `user`, or `assistant`
- content is a non-empty string of at most 4,000 characters
- optional `systemPrompt`, `temperature`, and `maxTokens` are in range

## Error contract

| Status | Code | Meaning |
| --- | --- | --- |
| 400/413 | `INVALID_REQUEST` | Body or input failed validation. |
| 503 | `PROVIDER_NOT_CONFIGURED` | `OPENAI_API_KEY` is missing. |
| 502 | `PROVIDER_AUTH_FAILED` | The provider rejected the credentials. |
| 502 | `PROVIDER_ERROR` | Provider request or response failed. |
| 500 | `INTERNAL_ERROR` | Unexpected server failure. |

## What it does not do

This route has no authentication, authorization, rate limiting, or persistence.
Add those before exposing it publicly. See
[`../../docs/security.md`](../../docs/security.md).

The route uses `runtime = "nodejs"`. If you change the runtime, verify your
provider and environment access still work.

For the full production-shaped implementation used by this repository, see
`apps/playground/app/lib/chatServer.ts` and `apps/playground/tests/chatHandler.test.ts`.
