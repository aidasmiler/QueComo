import { useCallback, useEffect, useRef, useState } from 'react';
import {
  webSpeechProvider,
  type SpeechErrorCode,
  type SpeechSession,
  type SpeechTranscriptionProvider,
} from './speech';

export type DictationStatus = 'idle' | 'listening';

export interface Dictation {
  supported: boolean;
  status: DictationStatus;
  /** Provisional words while the person speaks (not yet in the text). */
  interim: string;
  error: SpeechErrorCode | null;
  start: () => void;
  stop: () => void;
}

/**
 * Dictation state for one text box. Confirmed words go to `onFinal`; nothing is recorded or kept
 * besides that text. Stops when the component unmounts.
 */
export function useDictation(
  lang: string,
  onFinal: (text: string) => void,
  provider: SpeechTranscriptionProvider = webSpeechProvider,
): Dictation {
  const [status, setStatus] = useState<DictationStatus>('idle');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<SpeechErrorCode | null>(null);
  const session = useRef<SpeechSession | null>(null);
  const append = useRef(onFinal);
  useEffect(() => {
    append.current = onFinal;
  });

  const stop = useCallback(() => {
    session.current?.stop();
  }, []);

  const start = useCallback(() => {
    if (session.current) return;
    setError(null);
    setInterim('');
    setStatus('listening');
    session.current = provider.start(lang, {
      onResult: (finalText, provisional) => {
        if (finalText) append.current(finalText);
        setInterim(provisional);
      },
      onError: (code) => setError(code),
      onEnd: () => {
        session.current = null;
        setInterim('');
        setStatus('idle');
      },
    });
  }, [lang, provider]);

  useEffect(
    () => () => {
      session.current?.abort();
      session.current = null;
    },
    [],
  );

  return { supported: provider.isSupported(), status, interim, error, start, stop };
}
