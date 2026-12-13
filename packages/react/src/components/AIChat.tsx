import {
  forwardRef,
  useId,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
  type JSX,
  type KeyboardEvent,
} from "react";
import { useAIChat } from "../hooks/useAIChat.js";
import type { AIChatHandle, AIChatProps } from "../types/index.js";

/**
 * Ready-to-use chat interface backed by a PromptBridge `AIClient`.
 *
 * Ships unstyled markup with stable `pb-chat__*` class names. Import the
 * optional `promptbridge-react/styles.css` stylesheet for sensible defaults,
 * or target the class names from your own CSS. The outer container accepts
 * `className` and `style` for targeted overrides.
 */
export const AIChat = forwardRef<AIChatHandle, AIChatProps>(function AIChat(
  props,
  ref,
): JSX.Element {
  const {
    className,
    style,
    title = "AI Chat",
    placeholder = "Type a message...",
    sendLabel = "Send",
    clearLabel = "Clear",
    stopLabel = "Stop",
    emptyStateText = "No messages yet. Start the conversation.",
    disabled = false,
    showClearButton = true,
    ...hookOptions
  } = props;

  const {
    messages,
    sendMessage,
    isLoading,
    error,
    clearMessages,
    cancel,
  } = useAIChat(hookOptions);

  const [input, setInput] = useState("");
  const inputId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useImperativeHandle(
    ref,
    () => ({
      sendMessage,
      clearMessages,
      cancel,
      focusInput: () => textareaRef.current?.focus(),
    }),
    [sendMessage, clearMessages, cancel],
  );

  const trimmedInput = input.trim();
  const canSend = trimmedInput.length > 0 && !isLoading && !disabled;

  const submit = (): void => {
    if (!canSend) {
      return;
    }
    setInput("");
    void sendMessage(trimmedInput);
  };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    submit();
  };

  const handleInputKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>,
  ): void => {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      submit();
    }
  };

  const rootClassName = ["pb-chat", className].filter(Boolean).join(" ");
  const hasMessages = messages.length > 0;

  return (
    <section className={rootClassName} style={style} aria-label={title}>
      <header className="pb-chat__header">
        <h2 className="pb-chat__title">{title}</h2>
        <div className="pb-chat__actions">
          {isLoading ? (
            <button
              type="button"
              className="pb-chat__button pb-chat__button--stop"
              onClick={cancel}
            >
              {stopLabel}
            </button>
          ) : null}
          {showClearButton ? (
            <button
              type="button"
              className="pb-chat__button pb-chat__button--clear"
              onClick={clearMessages}
              disabled={!hasMessages && error === null && !isLoading}
            >
              {clearLabel}
            </button>
          ) : null}
        </div>
      </header>

      <div
        className="pb-chat__messages"
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        aria-busy={isLoading}
      >
        {hasMessages ? (
          <ol className="pb-chat__list">
            {messages.map((message) => (
              <li
                key={message.id}
                className={`pb-chat__message pb-chat__message--${message.role}`}
                data-role={message.role}
              >
                <span className="pb-chat__author" aria-hidden="true">
                  {message.role === "user" ? "You" : "Assistant"}
                </span>
                <span className="pb-chat__bubble">{message.content}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="pb-chat__empty">{emptyStateText}</p>
        )}

        {isLoading ? (
          <div className="pb-chat__loading" role="status">
            <span className="pb-chat__spinner" aria-hidden="true" />
            <span className="pb-chat__sr-only">Assistant is typing...</span>
          </div>
        ) : null}
      </div>

      {error !== null ? (
        <div className="pb-chat__error" role="alert">
          {error.message}
        </div>
      ) : null}

      <form className="pb-chat__form" onSubmit={handleFormSubmit}>
        <label className="pb-chat__label" htmlFor={inputId}>
          Message
        </label>
        <textarea
          ref={textareaRef}
          id={inputId}
          className="pb-chat__input"
          value={input}
          placeholder={placeholder}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleInputKeyDown}
          rows={2}
          disabled={disabled}
        />
        <button
          type="submit"
          className="pb-chat__button pb-chat__button--send"
          disabled={!canSend}
        >
          {sendLabel}
        </button>
      </form>
    </section>
  );
});

AIChat.displayName = "AIChat";
