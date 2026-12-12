import { RefreshCw, ShieldAlert } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

const DEFAULT_HCAPTCHA_SITEKEY = 'd28858a4-b61a-4176-b172-856ac9462790';
const SITEKEY =
  (import.meta.env.VITE_HCAPTCHA_SITEKEY as string | undefined)?.trim() ||
  DEFAULT_HCAPTCHA_SITEKEY;

interface HCaptchaApi {
  render: (
    container: HTMLElement,
    params: {
      sitekey: string;
      theme?: 'light' | 'dark';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }
  ) => string | number;
  reset: (widgetId?: string | number) => void;
  remove?: (widgetId?: string | number) => void;
}

declare global {
  interface Window {
    hcaptcha?: HCaptchaApi;
    __blepnetOnHcaptchaLoad?: () => void;
  }
}

let hcaptchaLoadPromise: Promise<HCaptchaApi> | null = null;

function loadHCaptchaScript(): Promise<HCaptchaApi> {
  if (typeof window !== 'undefined' && window.hcaptcha) {
    return Promise.resolve(window.hcaptcha);
  }
  if (hcaptchaLoadPromise) {
    return hcaptchaLoadPromise;
  }

  hcaptchaLoadPromise = new Promise<HCaptchaApi>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-blepnet-hcaptcha="true"]'
    );

    window.__blepnetOnHcaptchaLoad = () => {
      if (window.hcaptcha) {
        resolve(window.hcaptcha);
      } else {
        hcaptchaLoadPromise = null;
        reject(new Error('hCaptcha API недоступний'));
      }
    };

    if (existing) {
      if (window.hcaptcha) {
        resolve(window.hcaptcha);
      }
      return;
    }

    const script = document.createElement('script');
    script.src =
      'https://js.hcaptcha.com/1/api.js?render=explicit&hl=uk&onload=__blepnetOnHcaptchaLoad';
    script.async = true;
    script.defer = true;
    script.dataset.blepnetHcaptcha = 'true';
    script.onerror = () => {
      hcaptchaLoadPromise = null;
      reject(new Error('Не вдалося завантажити віджет hCaptcha'));
    };
    document.head.appendChild(script);
  });

  return hcaptchaLoadPromise;
}

interface HCaptchaWidgetProps {
  onTokenChange: (token: string | null) => void;
  resetSignal?: number;
  errorMessage?: string | null;
}

export const HCaptchaWidget: React.FC<HCaptchaWidgetProps> = ({
  onTokenChange,
  resetSignal = 0,
  errorMessage,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | number | null>(null);
  const onTokenChangeRef = useRef(onTokenChange);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    onTokenChangeRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    let cancelled = false;
    setLoadState('loading');

    loadHCaptchaScript()
      .then((api) => {
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = '';
        const isDark = document.documentElement.classList.contains('dark');
        const id = api.render(containerRef.current, {
          sitekey: SITEKEY,
          theme: isDark ? 'dark' : 'light',
          callback: (token: string) => {
            onTokenChangeRef.current(token);
          },
          'expired-callback': () => {
            onTokenChangeRef.current(null);
          },
          'error-callback': () => {
            onTokenChangeRef.current(null);
          },
        });
        widgetIdRef.current = id;
        setLoadState('ready');
      })
      .catch(() => {
        if (!cancelled) {
          setLoadState('error');
          onTokenChangeRef.current(null);
        }
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current !== null && window.hcaptcha?.remove) {
        try {
          window.hcaptcha.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup error
        }
      }
      widgetIdRef.current = null;
    };
  }, [retryCount]);

  useEffect(() => {
    if (resetSignal > 0 && widgetIdRef.current !== null && window.hcaptcha) {
      try {
        window.hcaptcha.reset(widgetIdRef.current);
      } catch {
        // ignore reset error
      }
      onTokenChangeRef.current(null);
    }
  }, [resetSignal]);

  return (
    <div className="space-y-2">
      <div className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col items-center justify-center min-h-[96px]">
        {loadState === 'loading' && (
          <span className="text-xs text-slate-400">
            Завантаження перевірки hCaptcha...
          </span>
        )}

        {loadState === 'error' ? (
          <div className="text-center space-y-2 py-2">
            <p className="text-xs text-rose-600 dark:text-rose-400">
              Не вдалося завантажити hCaptcha. Перевірте з’єднання або вимкніть
              блокувальник реклами.
            </p>
            <button
              type="button"
              onClick={() => {
                hcaptchaLoadPromise = null;
                setRetryCount((c) => c + 1);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Спробувати ще раз</span>
            </button>
          </div>
        ) : (
          <div
            ref={containerRef}
            className="flex items-center justify-center overflow-x-auto max-w-full"
          />
        )}
      </div>

      {errorMessage && (
        <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </p>
      )}
    </div>
  );
};
