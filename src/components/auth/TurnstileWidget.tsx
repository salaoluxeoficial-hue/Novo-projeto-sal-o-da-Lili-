import React, { useEffect, useRef } from 'react';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }
  ) => string;
  remove: (widgetId: string) => void;
  reset: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const RAW_TURNSTILE_SITE_KEY = String(import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
export const isTurnstileEnabled =
  RAW_TURNSTILE_SITE_KEY.length > 0 &&
  !/^(false|null|undefined|disabled|none|my_.*|your_.*)$/i.test(RAW_TURNSTILE_SITE_KEY);
export const TURNSTILE_SITE_KEY = isTurnstileEnabled ? RAW_TURNSTILE_SITE_KEY : '';

interface TurnstileWidgetProps {
  onTokenChange: (token: string | null) => void;
  onError?: (message: string) => void;
  resetTrigger?: number;
}

export const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
  onTokenChange,
  onError,
  resetTrigger = 0,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbackRef = useRef(onTokenChange);
  const errorCallbackRef = useRef(onError);

  useEffect(() => {
    callbackRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    errorCallbackRef.current = onError;
  }, [onError]);

  useEffect(() => {
    if (!isTurnstileEnabled || !containerRef.current) return;

    let cancelled = false;
    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return;
      if (widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore widget cleanup errors
        }
        widgetIdRef.current = null;
      }
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: TURNSTILE_SITE_KEY,
        theme: 'dark',
        callback: (token) => callbackRef.current(token),
        'expired-callback': () => callbackRef.current(null),
        'error-callback': () => {
          callbackRef.current(null);
          errorCallbackRef.current?.('Não foi possível validar o Turnstile. Tente novamente.');
        },
      });
    };

    const handleScriptError = () => {
      if (cancelled) return;
      callbackRef.current(null);
      errorCallbackRef.current?.('Não foi possível carregar a verificação de segurança.');
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src^="https://challenges.cloudflare.com/turnstile/v0/api.js"]'
      );
      if (existingScript) {
        existingScript.addEventListener('load', renderWidget, { once: true });
        existingScript.addEventListener('error', handleScriptError, { once: true });
      } else {
        const script = document.createElement('script');
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        script.addEventListener('load', renderWidget, { once: true });
        script.addEventListener('error', handleScriptError, { once: true });
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // Ignore cleanup errors
        }
        widgetIdRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (resetTrigger > 0 && widgetIdRef.current && window.turnstile) {
      try {
        window.turnstile.reset(widgetIdRef.current);
      } catch {
        // Ignore reset errors
      }
      callbackRef.current(null);
    }
  }, [resetTrigger]);

  if (!isTurnstileEnabled) return null;

  return (
    <div className="flex justify-center py-1">
      <div ref={containerRef} />
    </div>
  );
};
