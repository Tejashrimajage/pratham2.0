import { API_ENDPOINTS } from '@/utils/API/APIEndpoints';
import { get, post } from "./RestClient";
import axios from 'axios';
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
  const apiUrl: string =  API_ENDPOINTS.accountLogin;
  

  try {
    const captchaToken = await getRecaptchaToken(RECAPTCHA_LOGIN_ACTION);
    const response = await post(apiUrl, {
      username,
      password: await encryptPassword(password),
      captchaToken,
    });
    return response?.data;
  } catch (error) {
    console.error("error in login", error);
    throw error;
  }
};

export const refresh = async ({
  refresh_token,
}: RefreshParams): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.authRefresh;
  try {
    const response = await post(apiUrl, { refresh_token });
    return response?.data;
  } catch (error) {
    console.error("error in login", error);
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
    console.error("error in logout", error);
    throw error;
  }
};
export const logout = async (refreshToken: string): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.authLogout;
  try {
    const response = await post(apiUrl, { refresh_token: refreshToken });
    return response;
  } catch (error) {
    console.error("error in logout", error);
    throw error;
  }
};

export const getUserId = async (): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.userAuth;

  try {
    const token = localStorage.getItem('token');
    if (!token) {
      throw new Error('Authorization token not found');
    }

    const response = await axios.get(apiUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    return response?.data?.result;
  } catch (error) {
    console.error('Error in fetching user details', error);
    throw error;
  }
};
export const resetPassword = async (
  newPassword: any, username?:string): Promise<any> => {
  const apiUrl: string = API_ENDPOINTS.resetPassword
  try {
    const encryptedPassword = await encryptPassword(newPassword);
    const payload = username
      ? { newPassword: encryptedPassword, username }
      : { newPassword: encryptedPassword };
    const response = await post(apiUrl, payload);
    return response?.data;
  } catch (error) {
    console.error('error in reset', error);
   // throw error;
  }
};

export const getTenantInfo = async (): Promise<any> => {
  const apiUrl = API_ENDPOINTS.program;
  try {
    const response = await axios.get(apiUrl);
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const matchingTenants =
      response?.data?.result?.filter((tenant: any) =>
        tenant?.params?.uiConfig?.enable_domain?.includes(currentOrigin)
      ) || [];
    const programsData =
      matchingTenants.flatMap((t: any) => t?.children || []) || [];
    console.log("programsData", programsData)
    return { result: programsData };
  } catch (error) {
    console.error('Error in fetching tenant info', error);
    throw null;
  }
};

export const getPrathamTenantId = async (): Promise<any> => {
  const apiUrl = API_ENDPOINTS.program;
  try {
    const response = await axios.get(apiUrl);
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const matchingTenants =
      response?.data?.result?.filter((tenant: any) =>
        tenant?.params?.uiConfig?.enable_domain?.includes(currentOrigin)
      ) || [];
      return matchingTenants[0]?.tenantId;

  } catch (error) {
    console.error('Error in fetching tenant info', error);
    throw null;
  }
};