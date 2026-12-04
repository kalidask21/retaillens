import { useEffect, useRef, useState } from 'react';
import type { Retailer } from './api';
import { Chat, type ChatMessage } from './components/Chat';
import { useVoiceInput } from './useVoiceInput';

export function SearchHelper({
  retailer,
  onSearch,
}: {
  retailer: Retailer;
  onSearch: (query: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const voice = useVoiceInput(draft, setDraft);
  const previousRetailer = useRef(retailer);
  useEffect(() => {
    if (previousRetailer.current !== retailer) {
      voice.stop();
      previousRetailer.current = retailer;
    }
  }, [retailer, voice.stop]);
  function search(text: string) {
    const query = text
      .trim()
      .replace(/^(?:find|show me|search for)\s+/i, '')
      .trim();
    if (!query) return;
    voice.stop();
    onSearch(query);
    const label = retailer[0].toUpperCase() + retailer.slice(1);
    setMessages((previous) =>
      [
        ...previous,
        { id: crypto.randomUUID(), role: 'user' as const, text: text.trim(), retailer },
        {
          id: crypto.randomUUID(),
          role: 'helper' as const,
          text: `Searching ${label} for “${query}”. You’ll find the matching products above.`,
          retailer,
        },
      ].slice(-24),
    );
    setDraft('');
    setOpen(true);
  }
  const close = () => {
    voice.stop();
    setOpen(false);
  };
  return (
    <Chat
      retailer={retailer}
      open={open}
      messages={messages}
      draft={draft}
      listening={voice.listening}
      voiceStatus={voice.status}
      onDraftChange={(text) => {
        voice.stop();
        setDraft(text);
      }}
      onSend={search}
      onToggle={() => {
        if (open) close();
        else setOpen(true);
      }}
      onClose={close}
      onClear={() => {
        voice.stop();
        setMessages([]);
        setDraft('');
      }}
      onVoiceToggle={() => {
        setOpen(true);
        voice.toggle();
      }}
    />
  );
}
