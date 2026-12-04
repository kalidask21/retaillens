import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { fn } from 'storybook/test';
import { Chat, type ChatMessage } from './Chat';

const conversation: ChatMessage[] = [
  { id: '1', role: 'user', text: 'Find running shoes', retailer: 'walmart' },
  {
    id: '2',
    role: 'helper',
    text: 'Searching Walmart for “running shoes”. You’ll find the matching products above.',
    retailer: 'walmart',
  },
  { id: '3', role: 'user', text: 'Show me headphones', retailer: 'amazon' },
  {
    id: '4',
    role: 'helper',
    text: 'Searching Amazon for “headphones”. You’ll find the matching products above.',
    retailer: 'amazon',
  },
];
const meta = {
  title: 'Conversation/Chat',
  component: Chat,
  args: {
    retailer: 'amazon',
    open: true,
    messages: conversation,
    draft: '',
    listening: false,
    voiceStatus: '',
    onDraftChange: fn(),
    onSend: fn(),
    onToggle: fn(),
    onClose: fn(),
    onClear: fn(),
    onVoiceToggle: fn(),
  },
  decorators: [
    (Story) => (
      <div style={{ minHeight: 680, position: 'relative', transform: 'translateZ(0)' }}>
        <Story />
      </div>
    ),
  ],
  render: function Interactive(args) {
    const [draft, setDraft] = useState(args.draft);
    const [open, setOpen] = useState(args.open);
    const [messages, setMessages] = useState(args.messages);
    return (
      <Chat
        {...args}
        draft={draft}
        open={open}
        messages={messages}
        onDraftChange={(text) => {
          setDraft(text);
          args.onDraftChange(text);
        }}
        onToggle={() => {
          setOpen(!open);
          args.onToggle();
        }}
        onClose={() => {
          setOpen(false);
          args.onClose();
        }}
        onClear={() => {
          setMessages([]);
          setDraft('');
          args.onClear();
        }}
        onSend={(text) => {
          if (!text.trim()) return;
          args.onSend(text);
          setMessages((previous) => [
            ...previous,
            { id: crypto.randomUUID(), role: 'user', text, retailer: args.retailer },
          ]);
          setDraft('');
          setOpen(true);
        }}
      />
    );
  },
} satisfies Meta<typeof Chat>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Conversation: Story = {};
export const Welcome: Story = { args: { messages: [] } };
export const Listening: Story = {
  args: {
    listening: true,
    draft: 'running shoes',
    voiceStatus:
      'Listening… Speak, then review and send. Speech is processed by your browser’s voice service.',
  },
};
export const VoiceDenied: Story = {
  args: {
    voiceStatus: 'Microphone access was denied. Allow it in browser settings or type your message.',
  },
};
export const UnsupportedVoice: Story = {
  args: { voiceStatus: 'Voice input is unavailable in this browser. Please type your message.' },
};
export const Collapsed: Story = { args: { open: false, messages: [] } };
