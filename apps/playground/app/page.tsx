import { CodeBlock } from "./components/CodeBlock";
import { PlaygroundChat } from "./components/PlaygroundChat";

const INSTALL_SNIPPET = "npm install promptbridge promptbridge-react";

const CORE_SNIPPET = `import { createAIClient, createMockProvider } from "promptbridge";

const ai = createAIClient({ provider: createMockProvider() });

const response = await ai.generate({
  messages: [{ role: "user", content: "Explain provider adapters." }],
});

console.log(response.text);`;

const SERVER_SNIPPET = `import { createAIClient, createOpenAICompatibleProvider } from "promptbridge";

const ai = createAIClient({
  provider: createOpenAICompatibleProvider({
    apiKey: process.env.OPENAI_API_KEY!, // server-only
    model: process.env.OPENAI_MODEL || "gpt-4o-mini",
  }),
});

export async function POST(request: Request) {
  const { messages } = await request.json();
  // Validate and authorize here before calling the provider.
  const response = await ai.generate({ messages });
  return Response.json(response);
}`;

const BROWSER_SNIPPET = `"use client";

import { createAIClient, type ProviderAdapter } from "promptbridge";
import { AIChat } from "promptbridge-react";
import "promptbridge-react/styles.css";

const endpoint: ProviderAdapter = {
  name: "chat-endpoint",
  async generate(options) {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: options.messages }),
      signal: options.signal,
    });
    if (!response.ok) throw new Error("Chat request failed.");
    return response.json();
  },
};

const ai = createAIClient({ provider: endpoint });

export function Chat() {
  return <AIChat client={ai} />;
}`;

export default function Page() {
  return (
    <>
      <a className="skip-link" href="#playground">
        Skip to playground
      </a>

      <header className="site-header">
        <div className="site-header__inner">
          <a className="brand" href="#top" aria-label="PromptBridge home">
            <span className="brand__mark" aria-hidden="true">
              PB
            </span>
            <span className="brand__text">PromptBridge</span>
          </a>

          <nav className="site-nav" aria-label="Primary">
            <a href="#playground">Playground</a>
            <a href="#sdk">SDK</a>
            <a href="#architecture">Architecture</a>
            <a href="#docs">Docs</a>
          </nav>

          <span className="env-badge">Demo environment</span>
        </div>
      </header>

      <main id="top" className="page">
        <section className="hero">
          <p className="eyebrow">Developer playground</p>
          <h1>
            One integration. <span>Multiple AI possibilities.</span>
          </h1>
          <p className="hero__lead">
            Try the PromptBridge SDK in a real Next.js application. The mock
            provider works offline with no API key; the OpenAI-compatible
            provider is configured on the server and never exposes credentials
            to the browser.
          </p>
          <div className="hero__meta">
            <span className="pill">Next.js App Router</span>
            <span className="pill">TypeScript</span>
            <span className="pill">promptbridge-react</span>
          </div>
        </section>

        <PlaygroundChat />

        <section className="section" id="sdk">
          <div className="section__heading">
            <p className="eyebrow">Developer information</p>
            <h2>Built on two focused packages</h2>
            <p className="section__lead">
              <code>promptbridge</code> owns provider adapters, validation, and
              response normalization. <code>promptbridge-react</code> provides
              the <code>AIChat</code> component and <code>useAIChat</code> hook.
              The playground imports both as ordinary workspace packages.
            </p>
          </div>

          <div className="sdk-grid">
            <article className="panel">
              <h3 className="panel__title">Install</h3>
              <CodeBlock label="Terminal" code={INSTALL_SNIPPET} />
              <p className="hint">
                The core package is framework-agnostic. The React package has
                React as a peer dependency.
              </p>
            </article>

            <article className="panel">
              <h3 className="panel__title">Use the core client</h3>
              <CodeBlock label="generate.ts" code={CORE_SNIPPET} />
              <p className="hint">
                Send either a single <code>prompt</code> or a structured{" "}
                <code>messages</code> history — never both.
              </p>
            </article>
          </div>

          <div className="code-grid">
            <CodeBlock label="app/api/chat/route.ts (server)" code={SERVER_SNIPPET} />
            <CodeBlock label="app/chat.tsx (browser)" code={BROWSER_SNIPPET} />
          </div>
        </section>

        <section className="section" id="architecture">
          <div className="section__heading">
            <p className="eyebrow">Package architecture</p>
            <h2>Core stays independent of React</h2>
          </div>

          <div className="architecture-grid">
            <article className="panel arch-card">
              <h3 className="panel__title">promptbridge</h3>
              <p>
                Unified client, provider adapter interface, mock and
                OpenAI-compatible adapters, message validation, normalized
                responses, and a typed error hierarchy.
              </p>
              <ul className="tag-list">
                <li>createAIClient</li>
                <li>createMockProvider</li>
                <li>createOpenAICompatibleProvider</li>
                <li>ai.generate</li>
              </ul>
            </article>

            <article className="panel arch-card">
              <h3 className="panel__title">promptbridge-react</h3>
              <p>
                Conversation state, loading and error handling, cancellation,
                and an accessible chat component with optional styles.
              </p>
              <ul className="tag-list">
                <li>useAIChat</li>
                <li>AIChat</li>
                <li>AIChatHandle</li>
                <li>styles.css</li>
              </ul>
            </article>

            <article className="panel arch-card">
              <h3 className="panel__title">apps/playground</h3>
              <p>
                This Next.js app. It uses the mock provider by default and
                routes all real provider traffic through a validated server API
                route.
              </p>
              <ul className="tag-list">
                <li>App Router</li>
                <li>/api/chat</li>
                <li>Server-only env</li>
                <li>Vitest</li>
              </ul>
            </article>
          </div>
        </section>

        <section className="section" id="docs">
          <div className="section__heading">
            <p className="eyebrow">Documentation</p>
            <h2>Security architecture</h2>
          </div>

          <div className="docs-grid">
            <article className="panel">
              <h3 className="panel__title">Where the key lives</h3>
              <p>
                Provider credentials are read only inside{" "}
                <code>app/api/chat/route.ts</code> from{" "}
                <code>OPENAI_API_KEY</code>. The browser adapter contains no
                secret and posts to the local API route. No{" "}
                <code>NEXT_PUBLIC_</code> variables are used for credentials.
              </p>
            </article>

            <article className="panel">
              <h3 className="panel__title">What the route validates</h3>
              <p>
                JSON shape, provider id, message roles and content, non-empty
                messages, per-message and total size limits, message count,
                system prompt length, temperature, and max tokens.
              </p>
            </article>

            <article className="panel">
              <h3 className="panel__title">How errors are returned</h3>
              <p>
                Consistent <code>{`{ error, code }`}</code> JSON with safe
                messages. Upstream provider details and secrets are never
                returned to the client or logged.
              </p>
            </article>

            <article className="panel">
              <h3 className="panel__title">Further reading</h3>
              <p>
                See <code>packages/core/README.md</code>,{" "}
                <code>packages/react/README.md</code>, and{" "}
                <code>apps/playground/README.md</code> for setup, APIs, and the
                full integration walkthrough.
              </p>
            </article>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="site-footer__inner">
          <span>PromptBridge 0.1.0</span>
          <span className="site-footer__divider" aria-hidden="true">
            ·
          </span>
          <span>Local demonstration. Not a deployed production service.</span>
        </div>
      </footer>
    </>
  );
}
