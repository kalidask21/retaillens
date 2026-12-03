import { useEffect, useRef, useState } from 'react';
import type { Retailer } from './api';
import { Icon } from './Icon';

type Message = { role: 'user' | 'helper'; text: string };
export function SearchHelper({
  retailer,
  onSearch,
}: {
  retailer: Retailer;
  onSearch: (query: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const label = retailer[0].toUpperCase() + retailer.slice(1);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, open]);
  function search(text: string) {
    const query = text
      .trim()
      .replace(/^(?:find|show me|search for)\s+/i, '')
      .trim();
    if (!query) return;
    onSearch(query);
    setMessages((previous) =>
      [
        ...previous,
        { role: 'user' as const, text: text.trim() },
        {
          role: 'helper' as const,
          text: `Searching ${label} for “${query}”. You’ll find the matching products above.`,
        },
      ].slice(-12),
    );
    setDraft('');
    setOpen(true);
  }
  return (
    <aside
      className="chat-dock"
      aria-label="RetailLens search helper"
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setOpen(false);
          input.current?.focus();
        }
      }}
    >
      {open && (
        <section className="chat-panel" aria-label="RetailLens chat">
          <div className="chat-heading">
            <div>
              <span className="chat-avatar">
                <Icon name="chat" />
              </span>
              <div>
                <strong>RetailLens</strong>
                <span>Search helper · {label}</span>
              </div>
            </div>
            <button
              className="icon-button"
              aria-label="Close chat"
              onClick={() => {
                setOpen(false);
                input.current?.focus();
              }}
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="chat-log" ref={log} role="log" aria-live="polite">
            <p className="chat-greeting">What are you looking for?</p>
            {messages.length === 0 ? (
              <>
                <p className="chat-description">Tell me a product. I’ll find it in the catalog.</p>
                <div className="chat-examples">
                  {['Running shoes', 'Cilantro', 'Headphones'].map((query) => (
                    <button key={query} onClick={() => search(query)}>
                      {query}
                      <span aria-hidden="true">↗</span>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              messages.map((message, index) => (
                <p key={index} className={`chat-message ${message.role}`}>
                  <span className="sr-only">
                    {message.role === 'user' ? 'You' : 'RetailLens'}:{' '}
                  </span>
                  {message.text}
                </p>
              ))
            )}
          </div>
          <p className="chat-footnote">Searches this simulated catalog.</p>
        </section>
      )}
      <form
        className="chat-composer"
        onSubmit={(event) => {
          event.preventDefault();
          search(draft);
        }}
      >
        <button
          type="button"
          className="chat-toggle"
          aria-label={open ? 'Hide chat' : 'Open chat'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <Icon name="chat" />
        </button>
        <label className="sr-only" htmlFor="chat-message">
          Message RetailLens
        </label>
        <input
          ref={input}
          id="chat-message"
          placeholder="Ask RetailLens to find something…"
          maxLength={200}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button
          type="submit"
          className="chat-send"
          aria-label="Send message"
          disabled={!draft.trim()}
        >
          <Icon name="arrow" />
        </button>
      </form>
    </aside>
  );
}
