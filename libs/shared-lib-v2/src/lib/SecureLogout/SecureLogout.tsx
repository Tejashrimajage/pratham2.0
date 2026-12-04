'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import { LogoutResult, logoutSession } from '../../utils/API/secureLogout';

// Loose on purpose: fits both i18next's TFunction and the learner LanguageContext t().
type Translate = (key: string, options?: any) => any;

type SecureLogoutProps = {
  // Runs after the session is ended: clear app state, then redirect with a full page load.
  onLoggedOut: (result: LogoutResult) => void;
  onFailure?: (result: LogoutResult) => void;
  // Defaults to history.back().
  onCancel?: () => void;
  t?: Translate;
};

/** Logout screen: ends the backend session and offers a retry while it fails. */
export default function SecureLogout({
  onLoggedOut,
  onFailure,
  onCancel,
  t,
}: SecureLogoutProps) {
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const started = useRef(false);

  const tr = (key: string, fallback: string) => {
    const value = t?.(key, { defaultValue: fallback });
    return typeof value === 'string' && value && value !== key ? value : fallback;
  };

  const runLogout = useCallback(async () => {
    setBusy(true);
    setFailed(false);
    const result = await logoutSession();
    if (result.status === 'failed') {
      setBusy(false);
      setFailed(true);
      onFailure?.(result);
      return;
    }
    onLoggedOut(result);
  }, [onLoggedOut, onFailure]);

  useEffect(() => {
    // Strict mode runs effects twice; logout must start once.
    if (started.current) return;
    started.current = true;
    runLogout();
  }, [runLogout]);

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        p: 2,
        textAlign: 'center',
      }}
    >
      {busy && <CircularProgress />}
      {failed && (
        <>
          <Typography role="alert" variant="body1">
            {tr('COMMON.LOGOUT_FAILED', 'Logout failed, please retry')}
          </Typography>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button
              variant="outlined"
              onClick={() => (onCancel ? onCancel() : window.history.back())}
            >
              {tr('COMMON.BACK', 'Back')}
            </Button>
            <Button variant="contained" onClick={runLogout}>
              {tr('COMMON.RETRY', 'Retry')}
            </Button>
          </Box>
        </>
      )}
    </Box>
  );
}
