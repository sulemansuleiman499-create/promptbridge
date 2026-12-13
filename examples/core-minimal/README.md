# Core SDK minimal example

This script uses the offline mock provider. It needs no credentials and makes no
network requests.

```ts
import { createAIClient, createMockProvider } from "promptbridge";

const ai = createAIClient({
  provider: createMockProvider({ model: "example-mock", delayMs: 100 }),
  defaultSystemPrompt: "You are a concise assistant.",
});

const response = await ai.generate({
  messages: [
    { role: "user", content: "Explain provider adapters in one sentence." },
  ],
});

console.log(response.text);
```

## Run it

From the repository root:

```bash
npm install
npm run build:core
node examples/core-minimal/index.ts
```

Node.js 24 runs TypeScript directly. On Node 22.6+ use
`node --experimental-strip-types examples/core-minimal/index.ts`, or use your
preferred TypeScript runner.

To use a real provider, keep the key on the server and replace the mock with
`createOpenAICompatibleProvider`. See
[`../../docs/providers.md`](../../docs/providers.md).
