import { useEffect, useId, useRef } from 'react';

let scriptPromise;
const loadScript = () => {
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
  return scriptPromise;
};

export default function TurnstileWidget({ siteKey, onToken }) {
  const element = useRef(null);
  const widgetId = useRef(null);
  const reactId = useId();

  useEffect(() => {
    if (!siteKey) {
      onToken('');
      return undefined;
    }
    let active = true;
    loadScript().then(() => {
      if (!active || !element.current) return;
      widgetId.current = window.turnstile.render(element.current, {
        sitekey: siteKey,
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      });
    });
    return () => {
      active = false;
      if (widgetId.current != null && window.turnstile) window.turnstile.remove(widgetId.current);
    };
  }, [siteKey, onToken]);

  if (!siteKey) {
    return <div className="login-inline-error">Security verification is not configured.</div>;
  }
  return <div id={`turnstile-${reactId.replace(/:/g, '')}`} ref={element} />;
}
