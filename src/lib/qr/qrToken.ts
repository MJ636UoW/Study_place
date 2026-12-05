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
 * Parses bookingRef from ESZQR-<bookingRef>-<12_HEX_HMAC> safely even when bookingRef contains hyphens.
 */
export function extractBookingRefFromQr(rawToken: string): string | null {
  const match = (rawToken || "").trim().match(/^ESZQR-([A-Za-z0-9_-]+)-([A-Fa-f0-9]{12})$/);
  return match ? match[1] : null;
}

/**
 * Validates that a scanned QR token genuinely matches the customer's booking & login.
 */
export function verifyCustomerQrSignature(rawToken: string, seed: QrPassSeed): boolean {
  const expected = generateCustomerQrToken(seed);
  const actual = (rawToken || "").trim().toUpperCase();
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
}
