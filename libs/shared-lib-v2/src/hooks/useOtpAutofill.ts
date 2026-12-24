'use client';

import { useEffect, useRef } from 'react';

/**
 * Android app (React Native WebView) OTP autofill bridge.
 *
 * Page → app : { type: 'OTP_LISTEN_START', length } / { type: 'OTP_LISTEN_STOP' }
 * App → page : window event 'pratham:otp-received' with detail { otp: '4379' },
 *              dispatched by the app via webView.injectJavaScript().
 *
 * The app reads the SMS with Android's SMS User Consent API (the user taps
 * "Allow" once per SMS). This hook only fills the OTP; verification stays manual.
 * In a normal browser it does nothing.
 */
export const OTP_RECEIVED_EVENT = 'pratham:otp-received';

// window.ReactNativeWebView exists only inside the app's WebViews that handle
// messages (LoginScreen, PlpWebViewScreen, ForgotPassword), never in a browser.
const getNativeBridge = (): { postMessage: (msg: string) => void } | null => {
  if (typeof window === 'undefined') return null;
  return (window as any).ReactNativeWebView ?? null;
};

const postToApp = (message: Record<string, unknown>) => {
  try {
    getNativeBridge()?.postMessage(JSON.stringify(message));
  } catch (e) {
    console.error('OTP autofill: failed to message app', e);
  }
};

interface UseOtpAutofillOptions {
  /** Listen only while the OTP step is on screen. */
  enabled: boolean;
  length: number;
  /** Called with the received digits (exactly `length` of them). */
  onOtp: (otp: string) => void;
  /**
   * Changes on every OTP send (e.g. the hash returned by send-otp), so a
   * resend starts a fresh listener on the app side.
   */
  listenKey?: string | number;
}

export const useOtpAutofill = ({
  enabled,
  length,
  onOtp,
  listenKey,
}: UseOtpAutofillOptions) => {
  const onOtpRef = useRef(onOtp);
  onOtpRef.current = onOtp;

  useEffect(() => {
    if (!enabled || !getNativeBridge()) return;

    const handleOtp = (event: Event) => {
      const otp = String((event as CustomEvent)?.detail?.otp ?? '');
      if (new RegExp(`^\\d{${length}}$`).test(otp)) {
        onOtpRef.current(otp);
      }
    };

    window.addEventListener(OTP_RECEIVED_EVENT, handleOtp);
    postToApp({ type: 'OTP_LISTEN_START', length });

    return () => {
      window.removeEventListener(OTP_RECEIVED_EVENT, handleOtp);
      postToApp({ type: 'OTP_LISTEN_STOP' });
    };
  }, [enabled, length, listenKey]);
};
