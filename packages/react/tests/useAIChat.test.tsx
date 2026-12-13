import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AIClient, GenerateOptions, GenerateResponse } from "promptbridge";
import { useAIChat } from "../src/hooks/useAIChat.js";

const DEFAULT_RESPONSE: GenerateResponse = {
  text: "assistant reply",
  provider: "test",
  model: "test-model",
};

function createClient(
  impl?: (options: GenerateOptions) => Promise<GenerateResponse>,
) {
  const generate = vi.fn(
    impl ?? (async (_options: GenerateOptions): Promise<GenerateResponse> => DEFAULT_RESPONSE),
  );
  const client: AIClient = { provider: "test", generate };
  return { client, generate };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function toPlain(messages: ReadonlyArray<{ role: string; content: string }>) {
  return messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));
}

describe("useAIChat", () => {
  it("starts with an empty conversation and idle state", () => {
    const { client } = createClient();
    const { result } = renderHook(() => useAIChat({ client }));

    expect(result.current.messages).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(typeof result.current.sendMessage).toBe("function");
    expect(typeof result.current.clearMessages).toBe("function");
    expect(typeof result.current.cancel).toBe("function");
  });

  it("seeds initial messages with generated identifiers", () => {
    const { client } = createClient();
    const { result } = renderHook(() =>
      useAIChat({
        client,
        initialMessages: [
          { role: "user", content: "Hi" },
          { role: "assistant", content: "Hello" },
        ],
      }),
    );

    expect(toPlain(result.current.messages)).toEqual([
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
    ]);
    expect(result.current.messages[0]?.id).toBeTruthy();
    expect(result.current.messages[1]?.id).toBeTruthy();
    expect(result.current.messages[0]?.id).not.toBe(result.current.messages[1]?.id);
  });

  it("sends a user message and appends the assistant response", async () => {
    const onMessage = vi.fn();
    const { client, generate } = createClient();
    const { result } = renderHook(() => useAIChat({ client, onMessage }));

    await act(async () => {
      await result.current.sendMessage("Hello");
    });

    expect(generate).toHaveBeenCalledTimes(1);
    expect(toPlain(result.current.messages)).toEqual([
      { role: "user", content: "Hello" },
      { role: "assistant", content: "assistant reply" },
    ]);
    expect(result.current.isLoading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith(
      expect.objectContaining({ role: "assistant", content: "assistant reply" }),
    );
  });

  it("trims input and forwards the full conversation history to Core", async () => {
    const { client, generate } = createClient();
    const { result } = renderHook(() =>
      useAIChat({ client, systemPrompt: "Be concise.", temperature: 0.2, maxTokens: 120 }),
    );

    await act(async () => {
      await result.current.sendMessage("   Hello there   ");
    });

    const options = generate.mock.calls[0]![0];
    expect(options.messages).toEqual([{ role: "user", content: "Hello there" }]);
    expect(options.systemPrompt).toBe("Be concise.");
    expect(options.temperature).toBe(0.2);
    expect(options.maxTokens).toBe(120);
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it("sends prior assistant turns when continuing a conversation", async () => {
    const { client, generate } = createClient();
    const { result } = renderHook(() => useAIChat({ client }));

    await act(async () => {
      await result.current.sendMessage("First");
    });
    await act(async () => {
      await result.current.sendMessage("Second");
    });

    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1]![0].messages).toEqual([
      { role: "user", content: "First" },
      { role: "assistant", content: "assistant reply" },
      { role: "user", content: "Second" },
    ]);
    expect(toPlain(result.current.messages)).toEqual([
      { role: "user", content: "First" },
      { role: "assistant", content: "assistant reply" },
      { role: "user", content: "Second" },
      { role: "assistant", content: "assistant reply" },
    ]);
  });

  it("exposes loading state while a request is in flight", async () => {
    const deferred = createDeferred<GenerateResponse>();
    const { client } = createClient(() => deferred.promise);
    const { result } = renderHook(() => useAIChat({ client }));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.sendMessage("Hi");
    });

    expect(result.current.isLoading).toBe(true);
    expect(toPlain(result.current.messages)).toEqual([{ role: "user", content: "Hi" }]);

    await act(async () => {
      deferred.resolve(DEFAULT_RESPONSE);
      await pending;
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.messages).toHaveLength(2);
  });

  it("captures errors without corrupting conversation history", async () => {
    const onError = vi.fn();
    const { client } = createClient(async () => {
      throw new Error("Provider exploded");
    });
    const { result } = renderHook(() => useAIChat({ client, onError }));

    await act(async () => {
      await result.current.sendMessage("Hi");
    });

    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe("Provider exploded");
    expect(result.current.isLoading).toBe(false);
    expect(toPlain(result.current.messages)).toEqual([{ role: "user", content: "Hi" }]);
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it("ignores empty, whitespace-only, and non-string messages", async () => {
    const { client, generate } = createClient();
    const { result } = renderHook(() => useAIChat({ client }));

    await act(async () => {
      await result.current.sendMessage("");
      await result.current.sendMessage("   ");
      await result.current.sendMessage(42 as never);
    });

    expect(generate).not.toHaveBeenCalled();
    expect(result.current.messages).toEqual([]);
    expect(result.current.error).toBeNull();
  });

  it("prevents overlapping submissions while loading", async () => {
    const deferred = createDeferred<GenerateResponse>();
    const { client, generate } = createClient(() => deferred.promise);
    const { result } = renderHook(() => useAIChat({ client }));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.sendMessage("One");
    });
    await act(async () => {
      await result.current.sendMessage("Two");
    });

    expect(generate).toHaveBeenCalledTimes(1);
    expect(toPlain(result.current.messages)).toEqual([{ role: "user", content: "One" }]);

    await act(async () => {
      deferred.resolve(DEFAULT_RESPONSE);
      await pending;
    });

    expect(result.current.messages).toHaveLength(2);
  });

  it("clears the conversation and resets error state", async () => {
    const { client } = createClient(async () => {
      throw new Error("Nope");
    });
    const { result } = renderHook(() => useAIChat({ client }));

    await act(async () => {
      await result.current.sendMessage("Hi");
    });
    expect(result.current.error).not.toBeNull();

    act(() => {
      result.current.clearMessages();
    });

    expect(result.current.messages).toEqual([]);
    expect(result.current.error).toBeNull();
    expect(result.current.isLoading).toBe(false);
  });

  it("aborts the in-flight request when cancelled", async () => {
    const deferred = createDeferred<GenerateResponse>();
    const { client, generate } = createClient(() => deferred.promise);
    const { result } = renderHook(() => useAIChat({ client }));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.sendMessage("Hi");
    });
    const signal = generate.mock.calls[0]![0].signal!;
    expect(signal.aborted).toBe(false);

    act(() => {
      result.current.cancel();
    });

    expect(signal.aborted).toBe(true);
    expect(result.current.isLoading).toBe(false);

    await act(async () => {
      deferred.reject(new Error("aborted"));
      await pending;
    });

    expect(result.current.error).toBeNull();
    expect(result.current.messages).toHaveLength(1);
  });

  it("aborts pending requests on unmount without updating state", async () => {
    const deferred = createDeferred<GenerateResponse>();
    const { client, generate } = createClient(() => deferred.promise);
    const { result, unmount } = renderHook(() => useAIChat({ client }));

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.sendMessage("Hi");
    });
    const signal = generate.mock.calls[0]![0].signal!;
    expect(signal.aborted).toBe(false);

    unmount();
    expect(signal.aborted).toBe(true);

    deferred.reject(new Error("aborted"));
    await expect(pending).resolves.toBeUndefined();
  });

  it("keeps sendMessage stable across renders when inputs are unchanged", async () => {
    const { client } = createClient();
    const { result, rerender } = renderHook(() => useAIChat({ client }));

    const first = result.current.sendMessage;
    rerender();
    expect(result.current.sendMessage).toBe(first);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });
});
