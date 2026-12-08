/**
 * Strict validation for 12-digit Indian UPI UTR / RRN transaction references.
 * Blocks dummy, repeated-digit, and sequential test patterns (e.g. 123456789123, 000000000000).
 */
export interface UtrValidationResult {
  valid: boolean;
  cleanUtr: string;
  error?: string;
}

const KNOWN_FAKE_UTRS = new Set([
  "123456789012",
  "123456789123",
  "012345678901",
  "012345678912",
  "987654321098",
  "987654321234",
  "123123123123",
  "112233445566",
  "121212121212",
  "001122334455",
  "102030405060",
]);

export function validateUpiUtrFormat(rawUtr: string): UtrValidationResult {
  const cleanUtr = (rawUtr || "").replace(/\D/g, "").trim();

  if (cleanUtr.length !== 12) {
    return {
      valid: false,
      cleanUtr,
      error: "Please enter the exact 12-digit UPI UTR / Reference number from your payment receipt.",
    };
  }

  // Block all-same digit e.g. 000000000000, 111111111111, 999999999999
  if (/^(\d)\1{11}$/.test(cleanUtr)) {
    return {
      valid: false,
      cleanUtr,
      error: "Invalid UTR reference (repeated test digits are not accepted). Enter your real 12-digit bank UTR.",
    };
  }

  // Block common dummy patterns
  if (KNOWN_FAKE_UTRS.has(cleanUtr)) {
    return {
      valid: false,
      cleanUtr,
      error: "Test/sequential UTR numbers (like 123456789123) are rejected. Enter the genuine UTR from your UPI app receipt.",
    };
  }

  // Detect >= 8 consecutive strictly ascending/descending digits (mod 10)
  let maxAscRun = 1;
  let maxDescRun = 1;
  let ascRun = 1;
  let descRun = 1;
  for (let i = 1; i < cleanUtr.length; i++) {
    const prev = Number(cleanUtr[i - 1]);
    const curr = Number(cleanUtr[i]);
    ascRun = curr === (prev + 1) % 10 ? ascRun + 1 : 1;
    descRun = curr === (prev + 9) % 10 ? descRun + 1 : 1;
    if (ascRun > maxAscRun) maxAscRun = ascRun;
    if (descRun > maxDescRun) maxDescRun = descRun;
  }

  if (maxAscRun >= 8 || maxDescRun >= 8) {
    return {
      valid: false,
      cleanUtr,
      error: "Sequential dummy UTR pattern detected. Please enter the real 12-digit UTR from PhonePe/GPay/Paytm.",
    };
  }

  // Require at least 3 distinct digits across 12 digits
  if (new Set(cleanUtr.split("")).size < 3) {
    return {
      valid: false,
      cleanUtr,
      error: "Invalid UTR pattern. Please enter the genuine 12-digit transaction reference from your UPI app.",
    };
  }

  return { valid: true, cleanUtr };
}
