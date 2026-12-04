import { useCallback, useEffect, useRef, useState } from 'react';

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function useVoiceInput(draft: string, onChange: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState('');
  const active = useRef<Recognition | null>(null);
  const speechWindow = window as SpeechWindow;
  const Constructor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
  useEffect(
    () => () => {
      const recognition = active.current;
      active.current = null;
      if (recognition) {
        recognition.onresult = recognition.onerror = recognition.onend = null;
        recognition.abort();
      }
    },
    [],
  );

  const stop = useCallback(() => {
    const recognition = active.current;
    active.current = null;
    if (recognition) {
      recognition.onresult = recognition.onerror = recognition.onend = null;
      recognition.stop();
    }
    setListening(false);
    setStatus('');
  }, []);
  function toggle() {
    if (active.current) {
      stop();
      return;
    }
    if (!Constructor) {
      setStatus('Voice input is unavailable in this browser. Please type your message.');
      return;
    }
    const recognition = new Constructor();
    active.current = recognition;
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = true;
    const prefix = draft.trim();
    let heard = false;
    recognition.onresult = (event) => {
      heard = true;
      const transcript = Array.from(event.results, (result) => result[0].transcript).join(' ');
      onChange([prefix, transcript].filter(Boolean).join(' ').slice(0, 200));
    };
    recognition.onerror = ({ error }) => {
      setStatus(
        error === 'not-allowed' || error === 'service-not-allowed'
          ? 'Microphone access was denied. Allow it in browser settings or type your message.'
          : error === 'no-speech'
            ? 'No speech heard. Try the microphone again.'
            : 'Voice input could not connect. Please try again or type your message.',
      );
      recognition.onend = () => {
        active.current = null;
        setListening(false);
      };
      setListening(false);
    };
    recognition.onend = () => {
      active.current = null;
      setListening(false);
      setStatus(
        heard ? 'Voice added. Review your message, then send.' : 'No speech heard. Try again.',
      );
    };
    try {
      recognition.start();
      setListening(true);
      setStatus(
        'Listening… Speak, then review and send. Speech is processed by your browser’s voice service.',
      );
    } catch {
      active.current = null;
      setListening(false);
      setStatus('Microphone could not start. Please try again or type your message.');
    }
  }
  return { listening, status, toggle, stop };
}
