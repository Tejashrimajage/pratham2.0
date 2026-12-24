'use client';

import React, { useEffect, useState } from 'react';
import { Box, Typography, TextField, Button, Stack } from '@mui/material';
import { applyOtpInput, fillOtpFromText, otpBoxInputProps } from '@shared-lib-v2/utils/otpInput';
import { useOtpAutofill } from '@shared-lib-v2/hooks/useOtpAutofill';

const OtpVerificationComponent = ({
  maskedNumber,
  onResend,
  otp,
  setOtp,
}: {
  maskedNumber?: string;
  onResend?: () => void;
  otp: string[];
  setOtp: any;
}) => {
  // const [otp, setOtp] = useState<string[]>(['', '', '', '']);
  const [timer, setTimer] = useState(120);
  // Bumped on resend so the Android app starts listening for the new SMS
  const [sendCount, setSendCount] = useState(0);

  const focusBox = (index: number) => {
    const el = document.getElementById(`otp-${index}`);
    if (el) (el as HTMLInputElement).focus();
  };

  // Android app: fill the OTP from the SMS. Verify stays a manual tap.
  useOtpAutofill({
    enabled: true,
    length: otp.length,
    listenKey: sendCount,
    onOtp: (code) => {
      const filled = fillOtpFromText(code, otp.length);
      if (!filled) return;
      setOtp(filled);
      focusBox(otp.length - 1);
    },
  });

  useEffect(() => {
    if (timer === 0) return;
    const interval = setInterval(() => setTimer((prev) => prev - 1), 1000);
    return () => clearInterval(interval);
  }, [timer]);

  const handleChange = (index: number, value: string) => {
    const result = applyOtpInput(otp, index, value);
    if (!result) return;
    setOtp(result.otp);
    if (value) focusBox(result.focusIndex);
  };

  const handlePaste = (index: number, e: React.ClipboardEvent) => {
    e.preventDefault();
    handleChange(index, e.clipboardData.getData('text'));
  };

  const handleResend = () => {
    setTimer(120);
    setOtp(Array(otp.length).fill(''));
    setSendCount((c) => c + 1);
    onResend?.();
  };

  return (
    <Box textAlign="center" p={4}>
      <Typography mb={2}>
        We’ve sent an OTP to verify your number <strong>{maskedNumber}</strong>
      </Typography>

      <Stack direction="row" justifyContent="center" spacing={2} mb={2}>
        {otp.map((digit, idx) => (
          <TextField
            key={idx}
            id={`otp-${idx}`}
            value={digit}
            onChange={(e) => handleChange(idx, e.target.value)}
            onPaste={(e) => handlePaste(idx, e)}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && otp[idx] === '' && idx > 0) {
                const prevInput = document.getElementById(`otp-${idx - 1}`);
                if (prevInput) (prevInput as HTMLInputElement).focus();
              }
            }}
            inputProps={{
              ...otpBoxInputProps(idx, otp.length),
              style: { textAlign: 'center', fontSize: '20px' },
            }}
            sx={{ width: 50 }}
          />
        ))}
      </Stack>

      <Typography
        variant="body2"
        color="primary"
        sx={{ cursor: timer === 0 ? 'pointer' : 'default' }}
        onClick={timer === 0 ? handleResend : undefined}
      >
        {timer > 0 ? `Resend OTP in ${timer}s` : 'Resend OTP'}
      </Typography>
    </Box>
  );
};
export default OtpVerificationComponent;
