import crypto from "crypto";

export interface QrPassSeed {
  bookingRef: string;
  userEmail: string;
  seatId: string;
  startDate: string;
  endDate: string;
}

function getQrSecret(): string {
  return process.env.JWT_SECRET || process.env.QR_SIGNING_SECRET || "esz-qr-pass-secret-2026";
}

/**
 * Generates a deterministic, customer-specific, time-bound QR code payload:
 *   ESZQR-<bookingRef>-<12_HEX_HMAC>
 * Bound strictly to the customer's login email, bookingRef, seatId, and booked date window.
 */
export function generateCustomerQrToken(seed: QrPassSeed): string {
  const cleanRef = (seed.bookingRef || "ESZ").trim().replace(/[^A-Za-z0-9_-]/g, "");
  const canonical = [
    cleanRef,
    (seed.userEmail || "").trim().toLowerCase(),
    (seed.seatId || "").trim().toLowerCase(),
    (seed.startDate || "").slice(0, 10),
    (seed.endDate || seed.startDate || "").slice(0, 10),
  ].join("|");

  const sig = crypto
    .createHmac("sha256", getQrSecret())
    .update(canonical)
    .digest("hex")
    .slice(0, 12)
    .toUpperCase();

  return `ESZQR-${cleanRef}-${sig}`;
}

/**
 * Extracts raw token string from either a bare token (ESZQR-...) or a canonical verification URL
 * (https://elitestudyzone.in/verify/ESZQR-...).
 */
export function extractTokenFromQrOrUrl(rawInput: string): string {
  const trimmed = (rawInput || "").trim();
  const urlMatch = trimmed.match(/\/verify\/([^/?#\s]+)/i);
  if (urlMatch) {
    try {
      return decodeURIComponent(urlMatch[1]).trim();
    } catch {
      return urlMatch[1].trim();
    }
  }
  return trimmed;
}

/**
 * Returns the canonical public verification URL encoded inside website QR codes so scanning
 * from any phone camera, Gmail, downloaded PNG, or print opens the booking verification page.
 */
export function buildCanonicalQrVerifyUrl(
  tokenOrCode: string,
  siteUrl = "https://elitestudyzone.in"
): string {
  const base = (siteUrl || "https://elitestudyzone.in").replace(/\/+$/, "");
  return `${base}/verify/${encodeURIComponent((tokenOrCode || "").trim())}`;
}

/**
 * Parses bookingRef from ESZQR-<bookingRef>-<12_HEX_HMAC> (or a /verify/ URL wrapping it)
 * safely even when bookingRef contains hyphens.
 */
export function extractBookingRefFromQr(rawToken: string): string | null {
  const candidate = extractTokenFromQrOrUrl(rawToken);
  const match = candidate.match(/^ESZQR-([A-Za-z0-9_-]+)-([A-Fa-f0-9]{12})$/);
  return match ? match[1] : null;
}

/**
 * Validates that a scanned QR token (or /verify/ URL wrapping it) genuinely matches the
 * customer's booking & login.
 */
export function verifyCustomerQrSignature(rawToken: string, seed: QrPassSeed): boolean {
  const expected = generateCustomerQrToken(seed);
  const actual = extractTokenFromQrOrUrl(rawToken).toUpperCase();
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
}
