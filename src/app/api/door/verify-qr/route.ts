import { NextRequest, NextResponse } from "next/server";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import { AdminSettings } from "@/models/AdminSettings";
import { BiometricPunchLog } from "@/models/BiometricPunchLog";
import { extractBookingRefFromQr, verifyCustomerQrSignature } from "@/lib/qr/qrToken";
import { evaluateBookingTimeWindow } from "@/lib/dateUtils";
import { FITFAAT_CONFIG } from "@/lib/fitfaat";
import { BookingEngine } from "@/lib/booking/bookingEngine";

export const dynamic = "force-dynamic";

function extractFitFaatCodeEssl(rawQr: string): string | null {
  const trimmed = (rawQr || "").trim();
  const urlMatch = trimmed.match(/QR_(GU\d+)/i);
  if (urlMatch) return urlMatch[1].toUpperCase();
  const directMatch = trimmed.match(/^(GU\d+)$/i);
  if (directMatch) return directMatch[1].toUpperCase();
  return null;
}

async function verifyCustomerPass(rawQr: string) {
  const qr = (rawQr || "").trim();
  const bookingRef = extractBookingRefFromQr(qr);
  const fitfaatCode = !bookingRef ? extractFitFaatCodeEssl(qr) : null;

  if (!bookingRef && !fitfaatCode) {
    return {
      status: 400,
      body: {
        success: false,
        unlocked: false,
        error: "INVALID_QR_FORMAT",
        message: "Unrecognized QR format. Please present the official Elite Study Zone booking QR code.",
      },
    };
  }

  let matchedBooking: {
    bookingRef: string;
    userName: string;
    userEmail: string;
    userPhone: string;
    seatId: string;
    seatLabel: string;
    startDate: string;
    endDate: string;
    hours?: number;
    startHour?: number | null;
    dailySlot?: string;
    status: string;
    fitfaatUserId?: string;
  } | null = null;
  let matchedViaFitFaatCode = false;

  const mongoOk = await isMongoAvailable();
  if (mongoOk) {
    const doc = bookingRef
      ? await Booking.findOne({ bookingRef }).lean()
      : await Booking.findOne({ fitfaatCodeEssl: fitfaatCode, status: "confirmed" }).sort({ createdAt: -1 }).lean();
    if (doc) {
      matchedViaFitFaatCode = !bookingRef && Boolean(fitfaatCode);
      matchedBooking = {
        bookingRef: doc.bookingRef,
        userName: doc.userName || "Scholar",
        userEmail: doc.userEmail,
        userPhone: doc.userPhone || "",
        seatId: doc.seatId,
        seatLabel: doc.seatLabel || doc.seatId,
        startDate: new Date(doc.startDate).toISOString().split("T")[0],
        endDate: new Date(doc.endDate).toISOString().split("T")[0],
        hours: doc.hours,
        startHour: doc.startHour,
        dailySlot: doc.dailySlot,
        status: doc.status,
        fitfaatUserId: doc.fitfaatUserId,
      };
    }
  }

  if (!matchedBooking && bookingRef) {
    const reqMatch = BookingEngine.getAllRequests().find(
      (r) => r.requestNumber === bookingRef || r.id === bookingRef
    ) as any;
    if (reqMatch) {
      matchedBooking = {
        bookingRef: reqMatch.requestNumber || reqMatch.id,
        userName: reqMatch.userName || "Scholar",
        userEmail: reqMatch.userEmail || reqMatch.userId,
        userPhone: reqMatch.userPhone || "",
        seatId: reqMatch.seatId,
        seatLabel: reqMatch.seatLabel || reqMatch.seatId,
        startDate: reqMatch.startDate,
        endDate: reqMatch.endDate,
        hours: reqMatch.hours,
        startHour: reqMatch.startHour,
        dailySlot: reqMatch.dailySlot,
        status: reqMatch.status === "approved" ? "confirmed" : reqMatch.status,
      };
    }
  }

  if (!matchedBooking) {
    return {
      status: 404,
      body: {
        success: false,
        unlocked: false,
        error: "BOOKING_NOT_FOUND",
        message: "No booking found for this QR code.",
      },
    };
  }

  if (matchedBooking.status !== "confirmed") {
    return {
      status: 403,
      body: {
        success: false,
        unlocked: false,
        error: "PAYMENT_NOT_CONFIRMED",
        message: "Access Denied: Booking payment is not confirmed or has been cancelled.",
      },
    };
  }

  const sigValid = matchedViaFitFaatCode
    ? true
    : verifyCustomerQrSignature(qr, {
        bookingRef: matchedBooking.bookingRef,
        userEmail: matchedBooking.userEmail,
        seatId: matchedBooking.seatId,
        startDate: matchedBooking.startDate,
        endDate: matchedBooking.endDate,
      });

  if (!sigValid) {
    return {
      status: 403,
      body: {
        success: false,
        unlocked: false,
        error: "SIGNATURE_MISMATCH",
        message: "Access Denied: QR code does not match this customer's authorized reservation.",
      },
    };
  }

  const windowCheck = evaluateBookingTimeWindow({
    startDate: matchedBooking.startDate,
    endDate: matchedBooking.endDate,
    hours: matchedBooking.hours,
    startHour: matchedBooking.startHour,
    dailySlot: matchedBooking.dailySlot,
  });

  if (!windowCheck.isActiveNow) {
    return {
      status: 403,
      body: {
        success: false,
        unlocked: false,
        error: "OUTSIDE_TIME_WINDOW",
        windowStatus: windowCheck,
        message: `Access Denied: ${windowCheck.reason}`,
      },
    };
  }

  let doorUnlockApiUrl = process.env.FITFAAT_DOOR_UNLOCK_URL || "";
  if (mongoOk) {
    const settings = await AdminSettings.findOne().lean();
    if (settings?.doorUnlockApiUrl) doorUnlockApiUrl = settings.doorUnlockApiUrl;
  }

  let hardwareRelayTriggered = false;
  if (doorUnlockApiUrl) {
    try {
      const relayRes = await fetch(doorUnlockApiUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${FITFAAT_CONFIG.bearerToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          MasterId: FITFAAT_CONFIG.masterId,
          DeviceNo: FITFAAT_CONFIG.deviceId,
          UserId: matchedBooking.fitfaatUserId || matchedBooking.userEmail,
          UserMobile: matchedBooking.userPhone,
          BookingRef: matchedBooking.bookingRef,
          SeatId: matchedBooking.seatId,
          QrCode: qr,
          Timestamp: new Date().toISOString(),
        }),
        cache: "no-store",
      });
      hardwareRelayTriggered = relayRes.ok;
    } catch {
      hardwareRelayTriggered = false;
    }
  }

  if (mongoOk) {
    try {
      const numericRef = parseInt(matchedBooking.bookingRef.replace(/\D/g, "").slice(-6) || "1001", 10);
      await BiometricPunchLog.create({
        pin: Number.isNaN(numericRef) ? 1001 : numericRef,
        userName: matchedBooking.userName,
        seatId: matchedBooking.seatLabel || matchedBooking.seatId,
        type: "IN",
        terminal: `Door Machine QR Reader (${FITFAAT_CONFIG.deviceId})`,
        timestamp: new Date(),
        matchedScore: 100,
        verifyMode: 4,
      });
    } catch {}
  }

  return {
    status: 200,
    body: {
      success: true,
      unlocked: true,
      hardwareRelayTriggered,
      customerName: matchedBooking.userName,
      bookingRef: matchedBooking.bookingRef,
      seatLabel: matchedBooking.seatLabel,
      windowLabel: windowCheck.windowLabel,
      message: `Door Unlocked for ${matchedBooking.userName} (${matchedBooking.seatLabel}) • Valid ${windowCheck.windowLabel}`,
    },
  };
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code") || req.nextUrl.searchParams.get("qr") || "";
  if (!code) {
    return NextResponse.json(
      { success: false, unlocked: false, message: "Pass ?code=ESZQR-... to verify a customer QR pass." },
      { status: 400 }
    );
  }
  const res = await verifyCustomerPass(code);
  return NextResponse.json(res.body, { status: res.status });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawQr = body.qrCode || body.code || body.token || body.scannedQr || "";
    const res = await verifyCustomerPass(rawQr);
    return NextResponse.json(res.body, { status: res.status });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "QR verification failed";
    return NextResponse.json({ success: false, unlocked: false, message: msg }, { status: 500 });
  }
}
