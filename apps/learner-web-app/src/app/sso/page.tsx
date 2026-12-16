'use client';

import React, { Suspense, useEffect, useState, useRef } from 'react';
import {
  Box,
  Container,
  CircularProgress,
  Card,
  CardContent,
  Fade,
  keyframes,
} from '@mui/material';
import { useRouter, useSearchParams } from 'next/navigation';
import { post } from '@learner/utils/API/RestClient';
import { RoleId, TenantName, FilterKey } from '@learner/utils/app.constant';
import { showToastMessage } from '@learner/components/ToastComponent/Toastify';
import Header from '@learner/components/Header/Header';
import Image from 'next/image';
import welcomeGIF from '../../../public/images/welcome.gif';
import { getUserId } from '@learner/utils/API/LoginService';
import { getUserDetails } from '@learner/utils/API/userService';
import { getAcademicYear } from '@learner/utils/API/AcademicYearService';
import { telemetryFactory } from '@shared-lib-v2/DynamicForm/utils/telemetry';
import { logEvent } from '@learner/utils/googleAnalytics';
import { setSecureRefreshToken } from '@shared-lib-v2/utils/secureTokenStorage';
import { resetUserSession, setOrRemoveItem } from '@learner/utils/helper';

interface SSOAuthParams {
  accessToken: string;
  userId: string;
  tenantId: string;
  roleId: string;
  ssoProvider: string;
}

// Pulse animation for loading dots
const pulseAnimation = keyframes`
  0%, 80%, 100% { 
    transform: scale(0.8);
    opacity: 0.3;
  }
  40% { 
    transform: scale(1.2);
    opacity: 1;
  }
`;

// Success checkmark animation
const checkmarkAnimation = keyframes`
  0% {
    transform: scale(0) rotate(45deg);
    opacity: 0;
  }
  50% {
    transform: scale(1.2) rotate(45deg);
    opacity: 1;
  }
  100% {
    transform: scale(1) rotate(45deg);
    opacity: 1;
  }
`;

const SSOContent = () => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [processing, setProcessing] = useState(true);
  const [success, setSuccess] = useState(false);
  const [hasAuthenticated, setHasAuthenticated] = useState(false); // Prevent duplicate calls
  const authenticationRef = useRef(false); // Additional safeguard with useRef

  useEffect(() => {
    // Prevent duplicate authentication calls using both state and ref
    if (hasAuthenticated || authenticationRef.current) {
      console.log('Authentication already in progress or completed');
      return;
    }

    const handleSSOCallback = async () => {
      let sessionWasReset = false;
      try {
        // Mark authentication as started to prevent duplicates
        setHasAuthenticated(true);
        authenticationRef.current = true;
        console.log('Starting SSO authentication...');

        // Extract parameters from URL
        const env = searchParams.get('env');
        const tenantId = searchParams.get('tenantid');
        const accessToken = searchParams.get('accesstoken');
        const userId = searchParams.get('USER_ID');

        // Validate required parameters
        if (!env || !tenantId || !accessToken || !userId) {
          const missingParams = [];
          if (!env) missingParams.push('env');
          if (!tenantId) missingParams.push('tenantid');
          if (!accessToken) missingParams.push('accesstoken');
          if (!userId) missingParams.push('USER_ID');

          throw new Error(
            `Missing required parameters: ${missingParams.join(', ')}`
          );
        }

        // Prepare SSO authentication payload
        const ssoAuthData: SSOAuthParams = {
          accessToken,
          userId,
          tenantId,
          roleId: RoleId.STUDENT,
          ssoProvider: env,
        };

        // Make API call to authenticate
        const baseUrl = process.env.NEXT_PUBLIC_MIDDLEWARE_URL;
        const apiUrl = `${baseUrl}/user/sso/authenticate`;

        const response = await post(apiUrl, ssoAuthData);

        if (response?.data?.success || response?.data?.result) {
          setSuccess(true);
          // A new user is signing in: drop everything the previous user on
          // this browser left behind before writing the new session.
          resetUserSession();
          sessionWasReset = true;
          await handleSuccessfulLogin(response?.data?.result, tenantId);
          showToastMessage('Authentication successful!', 'success');

          // Redirect after brief success display
          setTimeout(() => {
            const landingPage = localStorage.getItem('landingPage') || '';

            if (landingPage) {
              router.push(landingPage);
            } else {
              router.push('/content');
            }
          }, 1500);
        } else {
          throw new Error(response?.data?.message || 'Authentication failed');
        }
      } catch (error: any) {
        console.error('SSO authentication error:', error?.response?.data?.params?.errmsg);
        showToastMessage(error?.response?.data?.params?.errmsg || 'Authentication failed', 'error');
        // Don't leave a half-written session behind.
        if (sessionWasReset) resetUserSession();
        setHasAuthenticated(false);
        authenticationRef.current = false;
        setTimeout(() => {
          window.location.href = '/pragyanpath';
        }, 2500);
        return;
      }
    
    finally {
        setTimeout(() => {
          setProcessing(false);
        }, 800);
      }
    };

    handleSSOCallback();
  }, [searchParams.toString()]); // Use toString() to stabilize the dependency

  // Writes the SSO user's whole session. Every tenant-specific key is written
  // (or removed when missing) right here, before the caller redirects, so no
  // value from a previous user on this browser can survive.
  const handleSuccessfulLogin = async (response: any, ssoTenantId: string) => {
    if (typeof window === 'undefined' || !window.localStorage) return;

    const token = response?.access_token;
    const refreshToken = response?.refresh_token;
    localStorage.setItem('token', token);
    if (refreshToken) {
      localStorage.setItem('refreshTokenForAndroid', refreshToken);
      await setSecureRefreshToken(refreshToken);
    }

    const userResponse = await getUserId();

    // The tenant the SSO callback was issued for; fall back to Pragyanpath by name.
    const tenant =
      userResponse?.tenantData?.find(
        (item: any) => item?.tenantId === ssoTenantId
      ) ||
      userResponse?.tenantData?.find(
        (item: any) => item?.tenantName === TenantName.PRAGYANPATH
      );
    const learnerRole =
      tenant?.roles?.find((role: any) => role?.roleName === 'Learner') ||
      tenant?.roles?.[0];
    const uiConfig = tenant?.params?.uiConfig;

    setOrRemoveItem('userId', userResponse?.userId);
    setOrRemoveItem('userIdName', userResponse?.username);
    setOrRemoveItem('firstName', userResponse?.firstName);
    setOrRemoveItem('lastName', userResponse?.lastName);
    setOrRemoveItem('tenantId', tenant?.tenantId);
    setOrRemoveItem('userProgram', tenant?.tenantName);
    setOrRemoveItem('templtateId', tenant?.templateId);
    setOrRemoveItem('roleId', learnerRole?.roleId);
    setOrRemoveItem('channelId', tenant?.channelId);
    setOrRemoveItem('collectionFramework', tenant?.collectionFramework);
    setOrRemoveItem('landingPage', uiConfig?.landingPage);
    localStorage.setItem('uiConfig', JSON.stringify(uiConfig || {}));
    document.cookie = `token=${token}; path=/; secure; SameSite=Strict`;

    // Content filters come from the user's profile; "NA" when a field is absent.
    localStorage.setItem(FilterKey.GROUP_MEMBERSHIP, JSON.stringify(['NA']));
    localStorage.setItem(FilterKey.JOB_FAMILY, JSON.stringify(['NA']));
    localStorage.setItem(FilterKey.PSU, JSON.stringify(['NA']));
    try {
      const res = await getUserDetails(userResponse?.userId, true);
      res?.result?.userData?.customFields?.forEach((field: any) => {
        const { label, selectedValues } = field;
        if (label === 'EMP_GROUP') {
          localStorage.setItem(FilterKey.GROUP_MEMBERSHIP, JSON.stringify(selectedValues));
        }
        if (label === 'JOB_FAMILY') {
          localStorage.setItem(FilterKey.JOB_FAMILY, JSON.stringify(selectedValues));
        }
        if (label === 'PSU') {
          localStorage.setItem(FilterKey.PSU, JSON.stringify(selectedValues));
        }
      });
    } catch (error) {
      console.error('SSO: failed to fetch user details for content filters', error);
    }

    if (tenant?.tenantName === TenantName.YOUTHNET) {
      const academicYearResponse = await getAcademicYear();
      if (academicYearResponse?.[0]?.id) {
        localStorage.setItem('academicYearId', academicYearResponse[0].id);
      }
    }

    telemetryFactory.interact({
      context: { env: 'sign-in', cdata: [] },
      edata: {
        id: 'sso-login-success',
        type: 'CLICK',
        pageid: 'sign-in',
        uid: userResponse?.userId || 'Anonymous',
      },
    });
    logEvent({
      action: 'successfully-login-in-learner-app-sso',
      category: 'SSO ERP',
      label: 'Login Button Clicked',
    });
  };

  return (
    <Box
      sx={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #FFFDF6, #F8EFDA)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Header />

      <Container
        maxWidth="sm"
        sx={{ flex: 1, display: 'flex', alignItems: 'center', py: 4 }}
      >
        <Card
          sx={{
            width: '100%',
            borderRadius: 3,
            boxShadow: 3,
            overflow: 'hidden',
          }}
        >
          <CardContent sx={{ p: 6, textAlign: 'center' }}>
            <Box
              display="flex"
              flexDirection="column"
              alignItems="center"
              gap={4}
            >
              {/* Animated GIF */}
              <Fade in={true}>
                <Box>
                  <Image
                    src={welcomeGIF}
                    alt="Authentication"
                    width={100}
                    height={100}
                    style={{
                      borderRadius: '50%',
                      boxShadow: '0 4px 20px rgba(253, 190, 22, 0.3)',
                    }}
                  />
                </Box>
              </Fade>

              {/* Loading State */}
              {processing && !success && (
                <Fade in={processing}>
                  <Box
                    display="flex"
                    flexDirection="column"
                    alignItems="center"
                    gap={3}
                  >
                    <CircularProgress
                      size={60}
                      thickness={4}
                      sx={{
                        color: '#FDBE16',
                        '& .MuiCircularProgress-circle': {
                          strokeLinecap: 'round',
                        },
                      }}
                    />

                    {/* Animated loading dots */}
                    <Box display="flex" gap={1} alignItems="center">
                      {[0, 1, 2].map((index) => (
                        <Box
                          key={index}
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            backgroundColor: '#FDBE16',
                            animation: `${pulseAnimation} 1.4s ease-in-out infinite`,
                            animationDelay: `${index * 0.2}s`,
                          }}
                        />
                      ))}
                    </Box>
                  </Box>
                </Fade>
              )}

              {/* Success State */}
              {success && (
                <Fade in={success}>
                  <Box
                    display="flex"
                    flexDirection="column"
                    alignItems="center"
                    gap={3}
                  >
                    {/* Success checkmark + pulse wrapper */}
                    <Box
                      sx={{
                        width: 80,
                        height: 80,
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {/* Success pulse effect */}
                      <Box
                        sx={{
                          width: 80,
                          height: 80,
                          borderRadius: '50%',
                          border: '2px solid #1A8825',
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          animation: `${pulseAnimation} 2s ease-in-out infinite`,
                          opacity: 0.3,
                        }}
                      />

                      {/* Success checkmark */}
                      <Box
                        sx={{
                          width: 60,
                          height: 60,
                          borderRadius: '50%',
                          backgroundColor: '#1A8825',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          position: 'relative',
                          animation: `${checkmarkAnimation} 0.6s ease-in-out`,
                        }}
                      >
                        <Box
                          sx={{
                            width: 24,
                            height: 12,
                            border: '3px solid white',
                            borderTop: 'none',
                            borderRight: 'none',
                            transform: 'rotate(-45deg)',
                            position: 'absolute',
                            top: '18px',
                            left: '18px',
                          }}
                        />
                      </Box>
                    </Box>
                  </Box>
                </Fade>
              )}
            </Box>
          </CardContent>
        </Card>
      </Container>
    </Box>
  );
};

const SSOPage = () => {
  return (
    <Suspense
      fallback={
        <Box
          sx={{
            minHeight: '100vh',
            background: 'linear-gradient(135deg, #FFFDF6, #F8EFDA)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <CircularProgress
            size={60}
            thickness={4}
            sx={{
              color: '#FDBE16',
              '& .MuiCircularProgress-circle': {
                strokeLinecap: 'round',
              },
            }}
          />
        </Box>
      }
    >
      <SSOContent />
    </Suspense>
  );
};

export default SSOPage;
