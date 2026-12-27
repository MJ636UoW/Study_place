import { NextRequest, NextResponse } from "next/server";
import { generateQrPngBuffer } from "@/lib/qr/qrPng";
import {
  buildCanonicalQrVerifyUrl,
  extractBookingRefFromQr,
  extractTokenFromQrOrUrl,
} from "@/lib/qr/qrToken";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rawToken = (req.nextUrl.searchParams.get("token") || "").trim();
  const cleanToken = extractTokenFromQrOrUrl(rawToken);
  const bookingRef = extractBookingRefFromQr(cleanToken);
  const rawMode = req.nextUrl.searchParams.get("raw") === "1";

  if (!bookingRef) {
    return NextResponse.json({ error: "Invalid QR pass token." }, { status: 400 });
  }

  try {
    if (await isMongoAvailable()) {
      const booking = await Booking.findOne({ bookingRef }).select("status").lean();
      if (booking && booking.status === "cancelled") {
        return NextResponse.json({ error: "Booking cancelled." }, { status: 410 });
      }
    }
  } catch {
    // Allow rendering QR image cleanly if DB check fails transiently
  }

  const qrPayload = rawMode ? cleanToken : buildCanonicalQrVerifyUrl(cleanToken);
  const pngBuffer = generateQrPngBuffer(qrPayload, 8);
  return new NextResponse(new Uint8Array(pngBuffer), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
