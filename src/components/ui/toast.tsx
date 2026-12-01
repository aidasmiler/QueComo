import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils/cn';

type ToastTone = 'success' | 'error' | 'info';
interface ToastAction {
  label: string;
  onClick: () => void;
}

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
  action?: ToastAction;
}

interface ToastApi {
  show: (message: string, tone?: ToastTone, options?: { action?: ToastAction }) => void;
  /** Lifts the toasts above a bar pinned to the bottom of the screen (e.g. a selection bar). */
  setRaised: (raised: boolean) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<ToastItem[]>([]);
  const [raised, setRaised] = useState(false);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const show = useCallback(
    (message: string, tone: ToastTone = 'success', options: { action?: ToastAction } = {}) => {
      const id = nextId.current++;
      setItems((current) => [...current.slice(-2), { id, message, tone, action: options.action }]);
      // Longer when there is something to do (an undo) or to read (an error).
      window.setTimeout(() => dismiss(id), tone === 'error' || options.action ? 8000 : 4000);
    },
    [dismiss],
  );

  const api = useMemo(() => ({ show, setRaised }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className={cn(
          'pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4',
          raised
            ? 'bottom-[calc(14rem+env(safe-area-inset-bottom))] lg:bottom-28'
            : 'bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-6',
        )}
      >
        {items.map((item) => (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className={cn(
              'shadow-float pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-md px-4 py-3 text-sm',
              item.tone === 'error' ? 'bg-danger text-white' : 'bg-charcoal-900 text-cream-50',
            )}
          >
            {item.tone === 'error' ? (
              <AlertCircle aria-hidden="true" className="size-5 shrink-0" />
            ) : (
              <CheckCircle2 aria-hidden="true" className="size-5 shrink-0 text-olive-200" />
            )}
            <span className="flex-1">{item.message}</span>
            {item.action && (
              <button
                type="button"
                onClick={() => {
                  dismiss(item.id);
                  item.action?.onClick();
                }}
                className="min-h-9 rounded-full px-3 font-semibold text-olive-200 underline underline-offset-4 hover:bg-white/10"
              >
                {item.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(item.id)}
              className="-mr-2 grid size-9 place-items-center rounded-full hover:bg-white/10"
              aria-label={t('actions.close')}
            >
              <X aria-hidden="true" className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
