/**
 * Provider identifiers shared by the browser and server code.
 * This module must stay free of server-only imports.
 */
export type PlaygroundProvider = "mock" | "openai";

export interface ProviderOption {
  id: PlaygroundProvider;
  label: string;
  summary: string;
}

export const PROVIDER_OPTIONS: readonly ProviderOption[] = [
  {
    id: "mock",
    label: "Mock provider",
    summary: "Deterministic replies. No API key, no external network.",
  },
  {
    id: "openai",
    label: "OpenAI-compatible",
    summary: "Calls a real provider from the server using OPENAI_API_KEY.",
  },
];

export function isPlaygroundProvider(
  value: unknown,
): value is PlaygroundProvider {
  return value === "mock" || value === "openai";
}

export function providerLabel(provider: PlaygroundProvider): string {
  return (
    PROVIDER_OPTIONS.find((option) => option.id === provider)?.label ??
    provider
  );
}
