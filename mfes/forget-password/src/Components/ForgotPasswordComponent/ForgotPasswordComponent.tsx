'use client';

import React, { useState } from 'react';
import { Box, Typography, TextField, Button, Paper } from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import { Loader } from '@shared-lib';
import { useTranslation } from '@shared-lib-v2/lib/context/LanguageContext';
import {
  MOBILE_NUMBER_LENGTH,
  isNumericInput,
  isValidMobileNumber,
} from '@forget-password/utils/Helper/helper';

const ForgotPasswordComponent = ({
  onNext,
}: {
  // May resolve with an error message (e.g. from the API) to show under the field.
  onNext: (value: string) => void | Promise<string | void>;
}) => {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value;
    // Digits only => mobile number: cap at 10 digits for typing and paste.
    // When the value got shorter (a deletion), keep it as is and let submit validate.
    if (
      isNumericInput(value.trim()) &&
      value.length > MOBILE_NUMBER_LENGTH &&
      value.length >= input.length
    ) {
      value = value.trim().slice(0, MOBILE_NUMBER_LENGTH);
    }
    setInput(value);
    setError('');
  };

  const handleNext = async () => {
    const value = input.trim();
    if (!value) return;
    if (isNumericInput(value) && !isValidMobileNumber(value)) {
      setError(
        t('FORGOT_PASSWORD.INVALID_MOBILE', {
          defaultValue: 'Please enter a valid 10-digit mobile number.',
        })
      );
      return;
    }
    const errorMessage = await onNext(value);
    if (errorMessage) {
      setError(errorMessage);
    }
  };

  return (
    <Box
      display="flex"
      flexDirection="column"
      alignItems="center"
      // justifyContent="center"
      minHeight="100vh"
      m="20px"
      //px={2}
    >
      <LockIcon sx={{ fontSize: 40, color: '#000', mb: 2 }} />

      <Typography
        sx={{
          fontWeight: 600,
          fontSize: '24px',
          lineHeight: '32px',
          letterSpacing: '0px',
          textAlign: 'center',
        }}
        gutterBottom
      >
        {t('FORGOT_PASSWORD.TITLE')} {/* Internationalized title */}
      </Typography>

      <Typography
        sx={{
          fontWeight: 400,
          fontSize: '16px',
          lineHeight: '24px',
          letterSpacing: '0.5px',
          textAlign: 'center',
          color: 'text.secondary',
          mb: 3,
        }}
      >
        {t('FORGOT_PASSWORD.SUBTITLE')} {/* Internationalized subtitle */}
      </Typography>

      <Paper
        elevation={3}
        sx={{
          p: 4,
          borderRadius: 3,
          width: '100%',
          maxWidth: 400,
          textAlign: 'center',
        }}
      >
        <TextField
          label={t('FORGOT_PASSWORD.INPUT_LABEL')}
          variant="outlined"
          fullWidth
          value={input}
          onChange={handleChange}
          error={!!error}
          helperText={error}
          margin="normal"
        />

        <Button
          variant="contained"
          disabled={!input.trim()}
          fullWidth
          sx={{
            mt: 2,
            backgroundColor: '#FFC107',
            color: '#000',
            fontWeight: 'bold',
            '&:hover': {
              backgroundColor: '#ffb300',
            },
            borderRadius: 9999,
            py: 1.2,
          }}
          onClick={handleNext}
        >
          {t('FORGOT_PASSWORD.BUTTON')} {/* Internationalized button text */}
        </Button>
      </Paper>
    </Box>
  );
};

export default ForgotPasswordComponent;
