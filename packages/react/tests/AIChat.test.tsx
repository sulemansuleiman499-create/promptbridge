import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AIClient, GenerateOptions, GenerateResponse } from "promptbridge";
import { AIChat } from "../src/components/AIChat.js";
import type { AIChatHandle } from "../src/types/index.js";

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

function getTextarea(): HTMLTextAreaElement {
  return screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement;
}

describe("AIChat", () => {
  it("renders the initial empty state and disabled send button", () => {
    const { client } = createClient();
    render(<AIChat client={client} title="Support" emptyStateText="Nothing here yet" />);

    expect(screen.getByRole("heading", { name: "Support" })).toBeInTheDocument();
    expect(screen.getByText("Nothing here yet")).toBeInTheDocument();
    expect(getTextarea()).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("supports customization through props", () => {
    const { client } = createClient();
    render(
      <AIChat
        client={client}
        title="Custom"
        placeholder="Ask anything"
        sendLabel="Go"
        clearLabel="Reset"
        emptyStateText="Empty"
        className="my-chat"
        style={{ maxWidth: 400 }}
      />,
    );

    const textarea = screen.getByRole("textbox", { name: "Message" });
    expect(textarea).toHaveAttribute("placeholder", "Ask anything");
    expect(screen.getByRole("button", { name: "Go" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reset" })).toBeInTheDocument();
    expect(screen.getByText("Empty")).toBeInTheDocument();
    const region = screen.getByRole("region");
    expect(region).toHaveClass("pb-chat", "my-chat");
    expect(region).toHaveStyle({ maxWidth: "400px" });
  });

  it("sends a message with the send button and renders both turns", async () => {
    const user = userEvent.setup();
    const { client, generate } = createClient();
    render(<AIChat client={client} />);

    await user.type(getTextarea(), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() => {
      expect(screen.getByText("assistant reply")).toBeInTheDocument();
    });

    expect(generate).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Hello")).toBeInTheDocument();
    expect(screen.getByText("Hello").closest("li")).toHaveAttribute("data-role", "user");
    expect(screen.getByText("assistant reply").closest("li")).toHaveAttribute(
      "data-role",
      "assistant",
    );
    expect(getTextarea()).toHaveValue("");
  });

  it("submits on Enter", async () => {
    const user = userEvent.setup();
    const { client, generate } = createClient();
    render(<AIChat client={client} />);

    await user.type(getTextarea(), "Via enter");
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(screen.getByText("assistant reply")).toBeInTheDocument();
    });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("does not submit on Shift+Enter and keeps a newline", async () => {
    const user = userEvent.setup();
    const { client, generate } = createClient();
    render(<AIChat client={client} />);

    const textarea = getTextarea();
    await user.type(textarea, "Line one");
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });

    expect(generate).not.toHaveBeenCalled();
    expect(textarea.value).toContain("\n");
  });

  it("shows a loading indicator and a stop button while generating", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<GenerateResponse>();
    const { client } = createClient(() => deferred.promise);
    render(<AIChat client={client} />);

    await user.type(getTextarea(), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    expect(screen.getByRole("log")).toHaveAttribute("aria-busy", "true");

    await act(async () => {
      deferred.resolve(DEFAULT_RESPONSE);
    });

    await waitFor(() => {
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
  });

  it("renders request errors in an alert", async () => {
    const user = userEvent.setup();
    const { client } = createClient(async () => {
      throw new Error("Provider is down");
    });
    render(<AIChat client={client} />);

    await user.type(getTextarea(), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Provider is down");
    expect(screen.getByText("Hello")).toBeInTheDocument();
  });

  it("clears the conversation", async () => {
    const user = userEvent.setup();
    const { client } = createClient();
    render(<AIChat client={client} />);

    await user.type(getTextarea(), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => {
      expect(screen.getByText("assistant reply")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Clear" }));

    expect(screen.queryByText("Hello")).not.toBeInTheDocument();
    expect(screen.queryByText("assistant reply")).not.toBeInTheDocument();
    expect(
      screen.getByText("No messages yet. Start the conversation."),
    ).toBeInTheDocument();
  });

  it("does not submit empty input", async () => {
    const user = userEvent.setup();
    const { client, generate } = createClient();
    render(<AIChat client={client} />);

    await user.type(getTextarea(), "   ");
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();

    await user.keyboard("{Enter}");
    expect(generate).not.toHaveBeenCalled();
  });

  it("honours the disabled prop", () => {
    const { client } = createClient();
    render(<AIChat client={client} disabled />);
    expect(getTextarea()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("exposes an imperative handle for external controls", async () => {
    const { client } = createClient();
    const ref = createRef<AIChatHandle>();
    render(<AIChat ref={ref} client={client} />);

    await act(async () => {
      await ref.current?.sendMessage("From an example prompt");
    });

    await waitFor(() => {
      expect(screen.getByText("assistant reply")).toBeInTheDocument();
    });
    expect(screen.getByText("From an example prompt")).toBeInTheDocument();

    act(() => {
      ref.current?.focusInput();
    });
    expect(getTextarea()).toHaveFocus();

    act(() => {
      ref.current?.clearMessages();
    });
    expect(
      screen.queryByText("From an example prompt"),
    ).not.toBeInTheDocument();
  });
});
