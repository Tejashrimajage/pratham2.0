import CentralizedModal from '@/components/CentralizedModal';
import Header from '@/components/Header';
import PasswordCreate from '@/components/PasswordCreate';
import { showToastMessage } from '@/components/Toastify';
import { setPassword } from '@/services/LoginService';
import WestIcon from '@mui/icons-material/West';
import { Box } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useTranslation } from 'next-i18next';
import { serverSideTranslations } from 'next-i18next/serverSideTranslations';
import { useRouter } from 'next/router';
import React, { useEffect, useRef, useState } from 'react';
import { useDirection } from '../hooks/useDirection';

/**
 * Set Password screen for users logged in with a temporary password
 * (User Read API -> result.userData.temporaryPassword === true).
 * Shows only the new Password + Confirm Password fields (no old password).
 * Calls POST /user/set-password with { newPassword }.
 */
const SetPassword = () => {
  const { t } = useTranslation();
  const theme = useTheme<any>();
  const router = useRouter();
  const { isRTL } = useDirection();
  const [passwordSet, setPasswordSet] = useState<boolean>(false);
  const isSubmitting = useRef(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.localStorage) {
      const token = localStorage.getItem('token');
      if (!token) {
        router.push('/login');
      }
    }
  }, []);

  const handleBackEvent = () => {
    window.history.back();
  };

  const handleSetPassword = async (newPassword: string) => {
    if (isSubmitting.current) return;
    isSubmitting.current = true;
    try {
      await setPassword(newPassword);
      localStorage.setItem('temporaryPassword', 'false');
      setPasswordSet(true);
    } catch (error: any) {
      console.error('Error setting password:', error);
      showToastMessage(
        error?.response?.data?.params?.err || t('COMMON.SOMETHING_WENT_WRONG'),
        'error'
      );
    } finally {
      isSubmitting.current = false;
    }
  };

  const handlePrimaryButton = () => {
    localStorage.setItem('skipResetPassword', 'true');
    router.push('/dashboard');
  };

  return (
    <Box>
      <Header />
      <Box sx={{ px: '16px', mt: 2, pb: '20px' }}>
        <Box sx={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <WestIcon
            onClick={handleBackEvent}
            sx={{
              color: theme.palette.warning['A200'],
              cursor: 'pointer',
              transform: isRTL ? ' rotate(180deg)' : 'unset',
            }}
          />
          <Box
            sx={{
              color: theme.palette.warning['A200'],
              fontWeight: '400',
              fontSize: '22px',
            }}
          >
            {t('LOGIN_PAGE.SET_PASSWORD')}
          </Box>
        </Box>
        <Box
          sx={{
            fontSize: '14px',
            color: theme.palette.warning['300'],
            fontWeight: '400',
            mt: 1.5,
          }}
        >
          {t('LOGIN_PAGE.CREATE_NEW')}
        </Box>
        <Box
          sx={{
            '@media (min-width: 700px)': {
              width: '50%',
              boxShadow: 'rgba(99, 99, 99, 0.2) 0px 2px 8px 0px',
              marginTop: '1.8rem',
              borderRadius: '16px',
            },
            width: '100%',
            marginTop: '2rem',
          }}
        >
          <Box sx={{ padding: '30px' }}>
            <PasswordCreate
              handleResetPassword={handleSetPassword}
              submitLabel={t('LOGIN_PAGE.SET_PASSWORD')}
            />
          </Box>
        </Box>
      </Box>
      <CentralizedModal
        icon={true}
        subTitle={t('LOGIN_PAGE.SUCCESSFULLY_RESET')}
        primary={t('COMMON.OKAY')}
        modalOpen={passwordSet}
        handlePrimaryButton={handlePrimaryButton}
      />
    </Box>
  );
};

export async function getStaticProps({ locale }: any) {
  return {
    props: {
      ...(await serverSideTranslations(locale, ['common'])),
    },
  };
}

export default SetPassword;
