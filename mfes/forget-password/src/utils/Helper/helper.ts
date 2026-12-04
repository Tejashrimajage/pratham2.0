export const maskMobileNumber = (mobile: string) => {
  if (mobile.length < 2) return mobile;
  const first = mobile[0];
  const last = mobile[mobile.length - 1];
  const masked = '*'.repeat(mobile.length - 2);
  return first + masked + last;
};

export const MOBILE_NUMBER_LENGTH = 10;

// Input made only of digits is treated as a mobile number; anything else is a username.
export const isNumericInput = (value: string) => /^\d+$/.test(value);

export const isValidMobileNumber = (value: string) =>
  new RegExp(String.raw`^\d{${MOBILE_NUMBER_LENGTH}}$`).test(value);

// Pulls the API's own error message (e.g. "User does not exist") from an axios error.
export const getApiErrorMessage = (error: unknown, fallback: string) =>
  (error as any)?.response?.data?.params?.errmsg || fallback;
