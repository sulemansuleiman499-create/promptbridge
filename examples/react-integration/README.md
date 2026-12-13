# React integration example

This example shows the browser side of a PromptBridge integration:

- `aiClient.ts` — a browser-safe `ProviderAdapter` that posts to `/api/chat`.
- `Chat.tsx` — `AIChat` plus an example-prompt button that uses `AIChatHandle`.

Neither file contains provider credentials.

## Use it

1. Copy `aiClient.ts` and `Chat.tsx` into your Next.js app (for example,
   `lib/aiClient.ts` and `app/chat/chat.tsx`).
2. Add the server route from
   [`../nextjs-route`](../nextjs-route/README.md).
3. Import the stylesheet once in `app/layout.tsx`:

   ```ts
   import "promptbridge-react/styles.css";
   ```

4. Render `Chat` from a page or another client component.

`AIChat` and `useAIChat` use hooks, so the file that renders them must be a client
component (`"use client"`).

## How it works

The browser adapter receives the core `GenerateOptions` from `AIChat` and forwards
the conversation to your endpoint. The endpoint returns the normalized
`GenerateResponse`, so `AIChat` can display the reply without knowing which
provider ran.

See [`../../docs/nextjs-integration.md`](../../docs/nextjs-integration.md) for the
full lifecycle and security guidance.
