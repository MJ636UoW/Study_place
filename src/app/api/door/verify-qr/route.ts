import { NextRequest, NextResponse } from "next/server";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import { AdminSettings } from "@/models/AdminSettings";
import { BiometricPunchLog } from "@/models/BiometricPunchLog";
import { extractBookingRefFromQr, verifyCustomerQrSignature } from "@/lib/qr/qrToken";
import { evaluateBookingTimeWindow } from "@/lib/dateUtils";
import { FITFAAT_CONFIG } from "@/lib/fitfaat";
import { BookingEngine } from "@/lib/booking/bookingEngine";
import { TEST_101_PASS, isTest101Active, matchesTest101Qr } from "@/lib/testPass101";

export const dynamic = "force-dynamic";

function extractFitFaatCodeEssl(rawQr: string): string | null {
  const trimmed = (rawQr || "").trim();
  const urlMatch = trimmed.match(/QR_([A-Z0-9]+?)(?:_v\d+)?(?:\.(?:png|jpg|jpeg|webp))?(?:[?#]|$)/i);
  if (urlMatch) return urlMatch[1].toUpperCase();
  const directMatch = trimmed.match(/^((?:GU\d+)|(?:\d+[A-Z]+\d*))$/i);
  if (directMatch) return directMatch[1].toUpperCase();
  return null;
}

function fitfaatCodeVariants(code: string): string[] {
  const upper = code.trim().toUpperCase();
  const digits = upper.match(/\d+/)?.[0];
  if (!digits) return [upper];
  return Array.from(new Set([upper, `${digits}LIB`, `GU${digits}`, digits]));
}

async function verifyCustomerPass(rawQr: string) {
  const qr = (rawQr || "").trim();

  // Permanent 24/7 Test 101 pass (no time/date limit until Admin disbands it)
  if (matchesTest101Qr(qr)) {
    const mongoOkTest = await isMongoAvailable();
    const isActive = await isTest101Active();
    if (!isActive) {
      return {
        status: 403,
        body: {
          success: false,
          unlocked: false,
          error: "PASS_DISBANDED",
          message: "Access Denied: Test 101 QR pass has been disbanded by Admin.",
        },
      };
    }

    let relayUrl = process.env.FITFAAT_DOOR_UNLOCK_URL || "";
    if (mongoOkTest) {
      try {
        const s = await AdminSettings.findOne().lean();
        if (s?.doorUnlockApiUrl) relayUrl = s.doorUnlockApiUrl;
      } catch {}
    }

    let hardwareRelayTriggered = false;
    if (relayUrl) {
      try {
        const relayRes = await fetch(relayUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${FITFAAT_CONFIG.bearerToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            MasterId: FITFAAT_CONFIG.masterId,
            DeviceNo: FITFAAT_CONFIG.deviceId,
            UserId: TEST_101_PASS.fitfaatUserId,
            UserMobile: TEST_101_PASS.phone,
            BookingRef: TEST_101_PASS.bookingRef,
            SeatId: TEST_101_PASS.seatId,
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

    if (mongoOkTest) {
      try {
        await BiometricPunchLog.create({
          pin: 101,
          userName: TEST_101_PASS.name,
          seatId: TEST_101_PASS.seatLabel,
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
        customerName: TEST_101_PASS.name,
        bookingRef: TEST_101_PASS.bookingRef,
        seatLabel: TEST_101_PASS.seatLabel,
        windowLabel: "24/7 Open Testing (Valid Until Disbanded)",
        message: `Door Unlocked for ${TEST_101_PASS.name} (${TEST_101_PASS.seatLabel} • Valid 24/7 Until Disbanded)`,
      },
    };
  }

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
    bookingMode?: "continuous" | "split";
    splitSessions?: Array<{ startHour: number; endHour: number; durationHours: number; label: string }>;
    lockerLabel?: string;
    status: string;
    fitfaatUserId?: string;
  } | null = null;
  let matchedViaFitFaatCode = false;

  const mongoOk = await isMongoAvailable();
  const fitfaatVariants = fitfaatCode ? fitfaatCodeVariants(fitfaatCode) : [];
  if (mongoOk) {
    const doc = bookingRef
      ? await Booking.findOne({ bookingRef }).lean()
      : await Booking.findOne({
          status: "confirmed",
          $or: fitfaatVariants.map((v) => ({
            fitfaatCodeEssl: { $regex: new RegExp(`^${v}$`, "i") },
          })),
        })
          .sort({ createdAt: -1 })
          .lean();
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
        bookingMode: doc.bookingMode,
        splitSessions: doc.splitSessions,
        lockerLabel: doc.lockerLabel,
        status: doc.status,
        fitfaatUserId: doc.fitfaatUserId,
      };
    }
  }

  if (!matchedBooking && (bookingRef || fitfaatCode)) {
    const reqMatch = BookingEngine.getAllRequests().find((r: any) =>
      bookingRef
        ? r.requestNumber === bookingRef || r.id === bookingRef
        : fitfaatVariants.includes((r.fitfaatCodeEssl || "").trim().toUpperCase()) && r.status === "approved"
    ) as any;
    if (reqMatch) {
      matchedViaFitFaatCode = !bookingRef && Boolean(fitfaatCode);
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
        bookingMode: reqMatch.bookingMode,
        splitSessions: reqMatch.splitSessions,
        lockerLabel: reqMatch.lockerLabel,
        status: reqMatch.status === "approved" ? "confirmed" : reqMatch.status,
        fitfaatUserId: reqMatch.fitfaatUserId,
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
    const isCancelled = matchedBooking.status === "cancelled" || matchedBooking.status === "rejected";
    return {
      status: 403,
      body: {
        success: false,
        unlocked: false,
        error: isCancelled ? "BOOKING_CANCELLED" : "PAYMENT_NOT_CONFIRMED",
        message: isCancelled
          ? "ACCESS DENIED – BOOKING CANCELLED."
          : "Access Denied: Booking payment is not confirmed.",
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
    splitSessions: matchedBooking.splitSessions,
  });

  if (!windowCheck.isActiveNow) {
    return {
      status: 403,
      body: {
        success: false,
        unlocked: false,
        error: "OUTSIDE_TIME_WINDOW",
        windowStatus: windowCheck,
        customerName: matchedBooking.userName,
        bookingRef: matchedBooking.bookingRef,
        seatLabel: matchedBooking.seatLabel,
        lockerLabel: matchedBooking.lockerLabel || "None",
        splitSessions: matchedBooking.splitSessions || [],
        dailySlot: matchedBooking.dailySlot || "",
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
      lockerLabel: matchedBooking.lockerLabel || "None",
      dailySlot: matchedBooking.dailySlot || "",
      splitSessions: matchedBooking.splitSessions || [],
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
