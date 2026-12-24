/**
 * Shared logic for split (one-box-per-digit) OTP inputs.
 *
 * A box can receive more than one character at once: a paste, iOS
 * "one-time-code" autofill, a keyboard suggestion (Gboard) or the Android
 * app pushing the code from the SMS. These helpers spread such input across
 * the boxes instead of keeping only the first digit.
 */

export interface OtpInputResult {
  otp: string[];
  /** Box that should receive focus after the update. */
  focusIndex: number;
}

/** Returns a new OTP array filled from the start with the first `length` digits of `text`. */
export const fillOtpFromText = (text: string, length: number): string[] | null => {
  const digits = (text || '').replace(/\D/g, '').slice(0, length);
  if (digits.length !== length) return null;
  return digits.split('');
};

/**
 * Applies the raw value of box `index` (from its onChange or onPaste) to `otp`.
 * Returns null when the value contains no digits and is not a deletion.
 */
export const applyOtpInput = (
  otp: string[],
  index: number,
  raw: string
): OtpInputResult | null => {
  const length = otp.length;
  const digits = (raw || '').replace(/\D/g, '');

  // Deletion
  if (raw === '') {
    const next = [...otp];
    next[index] = '';
    return { otp: next, focusIndex: index };
  }
  if (!digits) return null;

  // Full code (paste / autofill / suggestion): fill every box from the start
  if (digits.length >= length) {
    return { otp: digits.slice(0, length).split(''), focusIndex: length - 1 };
  }

  // Typing over a filled box: the input holds the old digit plus the new one
  let incoming = digits;
  if (digits.length === 2 && otp[index]) {
    incoming = digits[0] === otp[index] ? digits[1] : digits[0];
  }

  // Spread one or more digits from this box onwards
  const next = [...otp];
  let pos = index;
  for (const d of incoming) {
    if (pos >= length) break;
    next[pos] = d;
    pos += 1;
  }
  return { otp: next, focusIndex: Math.min(pos, length - 1) };
};

/** Input attributes for each OTP box (mobile numeric keypad, OS OTP autofill on the first box). */
export const otpBoxInputProps = (index: number, length: number) => ({
  // Allow a whole code to land in one box; applyOtpInput spreads it.
  maxLength: length,
  inputMode: 'numeric' as const,
  pattern: '[0-9]*',
  autoComplete: index === 0 ? 'one-time-code' : 'off',
  'aria-label': `OTP digit ${index + 1}`,
});
