import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SearchHelper } from './SearchHelper';

let recognition: MockRecognition;
class MockRecognition {
  lang = '';
  continuous = false;
  interimResults = false;
  onresult?: (event: unknown) => void;
  onerror?: (event: unknown) => void;
  onend?: () => void;
  start = vi.fn();
  stop = vi.fn();
  abort = vi.fn();
  constructor() {
    recognition = this;
  }
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it('dictates into the draft and only searches after sending', () => {
  vi.stubGlobal('webkitSpeechRecognition', MockRecognition);
  const onSearch = vi.fn();
  render(<SearchHelper retailer="walmart" onSearch={onSearch} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
  expect(screen.getByRole('button', { name: 'Stop voice input' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  act(() => recognition.onresult?.({ results: [[{ transcript: 'running shoes' }]] }));
  expect(screen.getByLabelText('Message RetailLens')).toHaveValue('running shoes');
  expect(onSearch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(onSearch).toHaveBeenCalledWith('running shoes');
  expect(recognition.stop).toHaveBeenCalled();
});
it('explains unsupported browsers without preventing typing', () => {
  vi.stubGlobal('SpeechRecognition', undefined);
  vi.stubGlobal('webkitSpeechRecognition', undefined);
  render(<SearchHelper retailer="walmart" onSearch={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
  expect(screen.getByRole('status')).toHaveTextContent('unavailable');
  fireEvent.change(screen.getByLabelText('Message RetailLens'), { target: { value: 'cilantro' } });
  expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
});

it('keeps a permission error visible and aborts capture on unmount', () => {
  vi.stubGlobal('webkitSpeechRecognition', MockRecognition);
  const { unmount } = render(<SearchHelper retailer="walmart" onSearch={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
  act(() => {
    recognition.onerror?.({ error: 'not-allowed' });
    recognition.onend?.();
  });
  expect(screen.getByRole('status')).toHaveTextContent('Microphone access was denied');
  fireEvent.click(screen.getByRole('button', { name: 'Start voice input' }));
  unmount();
  expect(recognition.abort).toHaveBeenCalled();
});
