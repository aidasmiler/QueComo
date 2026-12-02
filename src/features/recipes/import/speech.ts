/**
 * Speech-to-text providers (PRODUCT_SPEC §107.2). Today only the browser's Web Speech API; an
 * external transcription service could implement the same interface later without touching the
 * form. No audio is recorded or stored by QuéComo: the browser hands back text only.
 */

export type SpeechErrorCode =
  /** The person (or the browser settings) denied the microphone. */
  | 'notAllowed'
  /** Recognition is blocked here (e.g. some installed PWAs or policies). */
  | 'unavailable'
  | 'noSpeech'
  | 'noMicrophone'
  /** The browser's recognition service needs a connection. */
  | 'network'
  | 'language'
  | 'other';

export interface SpeechHandlers {
  /** `finalText`: newly confirmed words to append. `interim`: provisional words, replaced each time. */
  onResult: (finalText: string, interim: string) => void;
  onError: (code: SpeechErrorCode) => void;
  /** The provider stopped listening for good (after `stop()` or an error). */
  onEnd: () => void;
}

export interface SpeechSession {
  stop: () => void;
  abort: () => void;
}

export interface SpeechTranscriptionProvider {
  isSupported: () => boolean;
  /** Must be called from a user gesture (tap) so the browser can ask for the microphone. */
  start: (lang: string, handlers: SpeechHandlers) => SpeechSession;
}

// Minimal typing of the Web Speech API: TypeScript's DOM library does not include it.
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: RecognitionAlternative | undefined;
}
interface RecognitionEvent {
  readonly resultIndex: number;
  readonly results: { readonly length: number; [index: number]: RecognitionResult | undefined };
}
interface RecognitionErrorEvent {
  readonly error: string;
}
interface BrowserRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionConstructor = new () => BrowserRecognition;

function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERROR_CODES: Record<string, SpeechErrorCode> = {
  'not-allowed': 'notAllowed',
  'service-not-allowed': 'unavailable',
  'no-speech': 'noSpeech',
  'audio-capture': 'noMicrophone',
  network: 'network',
  'language-not-supported': 'language',
};

/** Android Chrome repeats earlier words in continuous mode, so there we restart after each phrase. */
const isAndroid = () => typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

/** Restarts allowed in one session: enough for a long recipe, never an endless loop. */
const MAX_RESTARTS = 60;

export const webSpeechProvider: SpeechTranscriptionProvider = {
  isSupported: () => recognitionConstructor() !== null,
  start(lang, handlers) {
    const Recognition = recognitionConstructor();
    if (!Recognition) {
      handlers.onError('unavailable');
      handlers.onEnd();
      return { stop: () => undefined, abort: () => undefined };
    }
    const continuous = !isAndroid();
    let wanted = true;
    let restarts = 0;
    const session = { current: null as BrowserRecognition | null };

    const create = (): BrowserRecognition => {
      const recognition = new Recognition();
      recognition.lang = lang;
      recognition.continuous = continuous;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        let finalText = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript ?? '';
          if (result?.isFinal) finalText += transcript;
          else interim += transcript;
        }
        handlers.onResult(finalText.trim(), interim.trim());
      };
      recognition.onerror = (event) => {
        if (event.error === 'aborted') return;
        // Silence in non-continuous mode is normal: keep listening until the person stops.
        if (event.error === 'no-speech' && !continuous && wanted) return;
        wanted = false;
        handlers.onError(ERROR_CODES[event.error] ?? 'other');
      };
      recognition.onend = () => {
        if (wanted && restarts < MAX_RESTARTS) {
          restarts += 1;
          try {
            session.current = create();
            session.current.start();
            return;
          } catch {
            wanted = false;
          }
        }
        handlers.onResult('', '');
        handlers.onEnd();
      };
      return recognition;
    };

    session.current = create();
    try {
      session.current.start();
    } catch {
      handlers.onError('other');
      handlers.onEnd();
    }
    return {
      stop: () => {
        wanted = false;
        session.current?.stop();
      },
      abort: () => {
        wanted = false;
        session.current?.abort();
      },
    };
  },
};
