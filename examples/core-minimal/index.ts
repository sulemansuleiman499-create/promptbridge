import { createAIClient, createMockProvider } from "promptbridge";

async function main(): Promise<void> {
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
  console.log(`provider=${response.provider} model=${response.model}`);
}

void main();
