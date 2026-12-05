import { NextRequest, NextResponse } from "next/server";
import { generateQrPngBuffer } from "@/lib/qr/qrPng";
import { extractBookingRefFromQr } from "@/lib/qr/qrToken";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = (req.nextUrl.searchParams.get("token") || "").trim();
  const bookingRef = extractBookingRefFromQr(token);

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

  const pngBuffer = generateQrPngBuffer(token, 7);
  return new NextResponse(new Uint8Array(pngBuffer), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
