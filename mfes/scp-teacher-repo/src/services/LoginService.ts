import axios from 'axios';
import { post } from './RestClient';
import API_ENDPOINTS from '@/utils/API/APIEndpoints';
import {
  getRecaptchaToken,
  RECAPTCHA_LOGIN_ACTION,
} from '@shared-lib-v2/utils/recaptcha';
import { encryptPassword } from '@shared-lib-v2/utils/passwordEncryption';

interface LoginParams {
  username: string;
  password: string;
}

interface RefreshParams {
  refresh_token: string;
}

export const login = async ({
  username,
  password,
}: LoginParams): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.accountLogin

  try {
    const captchaToken = await getRecaptchaToken(RECAPTCHA_LOGIN_ACTION);
    const response = await post(apiUrl, {
      username,
      password: await encryptPassword(password),
      captchaToken,
    });
    return response?.data;
  } catch (error) {
    console.error('error in login', error);
    throw error;
  }
};

export const refresh = async ({
  refresh_token,
}: RefreshParams): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.authRefresh
  try {
    const response = await post(apiUrl, { refresh_token });
    return response?.data;
  } catch (error) {
    console.error('error in login', error);
    throw error;
  }
};

// accessToken is passed in because /logout clears localStorage before this call runs.
export const logoutV2 = async (
  refreshToken: string,
  accessToken: string
): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.authLogoutV2;
  try {
    const response = await post(
      apiUrl,
      { refresh_token: refreshToken },
      { Authorization: `Bearer ${accessToken}` }
    );
    return response;
  } catch (error) {
    console.error('error in logout', error);
    throw error;
  }
};

export const logout = async (refreshToken: string): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.authLogout
  try {
    const response = await post(apiUrl, { refresh_token: refreshToken });
    return response;
  } catch (error) {
    console.error('error in logout', error);
    throw error;
  }
};

export const resetPassword = async (
  newPassword: any): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.resetPassword
  try {
    const response = await post(apiUrl, {
      newPassword: await encryptPassword(newPassword),
    });
    return response?.data;
  } catch (error) {
    console.error('error in reset', error);
    throw error;
  }
};

// Set Password for users logged in with a temporary password
// (User Read API -> userData.temporaryPassword === true).
// Authenticated via the Bearer token added by the axios interceptor.
export const setPassword = async (newPassword: string): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.setPassword;
  try {
    const response = await post(apiUrl, {
      newPassword: await encryptPassword(newPassword),
    });
    return response?.data;
  } catch (error) {
    console.error('error in set password', error);
    throw error;
  }
};

export const forgotPasswordAPI = async (
  newPassword: any  , token: any): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.forgotPassword
  try {
    const response = await post(apiUrl, {
      newPassword: await encryptPassword(newPassword),
      token,
    });
    return response?.data;
  } catch (error) {
    console.error('error in reset', error);
    throw error;
  }
};


export const resetPasswordLink = async (
  username: any , ): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.passwordResetLink
  try {
    let redirectUrl = process.env.NEXT_PUBLIC_FRONTEND_BASE_URL  || ''
    if(redirectUrl === ''  && typeof window !== 'undefined' ){
      redirectUrl = window.location.origin
    }
    const response = await post(apiUrl, { username  , redirectUrl});
    return response?.data;
  } catch (error) {
    console.error('error in reset', error);
    throw error;
  }
};



// export const successfulNotification = async (
//   isQueue:boolean,
//   context: any,
//   key: any,
//   email: any
// ): Promise<any> => {
//   const apiUrl: string =   `${process.env.NEXT_PUBLIC_MIDDLEWARE_URL}/notification/send`;
//   try {
//     const response = await post(apiUrl, { isQueue, context, key, email });
//     return response?.data;
//   } catch (error) {
//     console.error('error in reset', error);
//     throw error;
//   }
// };




