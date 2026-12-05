import { NextRequest, NextResponse } from "next/server";
import { isMongoAvailable } from "@/lib/hybridDb";
import { AdminSettings } from "@/models/AdminSettings";
import { Booking } from "@/models/Booking";
import { BiometricPunchLog } from "@/models/BiometricPunchLog";
import { evaluateBookingTimeWindow } from "@/lib/dateUtils";
import { FITFAAT_CONFIG } from "@/lib/fitfaat";
import { BookingEngine } from "@/lib/booking/bookingEngine";

export const dynamic = "force-dynamic";

export interface QrDoorLogItem {
  id: string;
  userName: string;
  userEmail: string;
  seatId: string;
  bookingRef: string;
  action: string;
  method: string;
  terminal: string;
  timestamp: string;
  hardwareRelayTriggered: boolean;
}

const recentQrDoorLogs: QrDoorLogItem[] = [];

function normalizeQrMatch(scannedRaw: string, expectedMachineQr: string): boolean {
  const scanned = (scannedRaw || "").trim().toUpperCase();
  const expected = (expectedMachineQr || "ESZ-DOOR-SDE7261100184").trim().toUpperCase();
  const deviceId = (FITFAAT_CONFIG.deviceId || "SDE7261100184").trim().toUpperCase();

  if (!scanned) return false;
  if (scanned === expected || scanned === deviceId) return true;
  if (scanned.includes(expected) || scanned.includes(deviceId)) return true;
  return false;
}

export async function GET(req: NextRequest) {
  let doorQrCode = process.env.DOOR_MACHINE_QR_CODE || "ESZ-DOOR-SDE7261100184";
  let hasRemoteUnlockApi = Boolean(process.env.FITFAAT_DOOR_UNLOCK_URL);
  const logs: QrDoorLogItem[] = [...recentQrDoorLogs];

  try {
    if (await isMongoAvailable()) {
      const settings = await AdminSettings.findOne().lean();
      if (settings?.doorQrCode) doorQrCode = settings.doorQrCode;
      if (settings?.doorUnlockApiUrl) hasRemoteUnlockApi = true;

      const dbLogs = await BiometricPunchLog.find({ verifyMode: 4 })
        .sort({ timestamp: -1 })
        .limit(30)
        .lean();

      for (const l of dbLogs) {
        const id = String(l._id);
        if (!logs.some((x) => x.id === id)) {
          logs.push({
            id,
            userName: l.userName || "Scholar",
            userEmail: "",
            seatId: l.seatId || "Desk",
            bookingRef: `QR-${l.pin || 0}`,
            action: l.type === "OUT" ? "QR Exit Logged" : "QR Door Scan Verified",
            method: "QR Code Scanner",
            terminal: l.terminal || "Door QR Scanner",
            timestamp: new Date(l.timestamp).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
            hardwareRelayTriggered: hasRemoteUnlockApi,
          });
        }
      }
    }
  } catch (err) {
    console.warn("[Door QR GET] Error:", err);
  }

  const isAdmin = req.cookies.get("esz_admin_session")?.value === "active_token_9842";
  const isDisplayKiosk = req.nextUrl.searchParams.get("display") === "1";

  return NextResponse.json({
    success: true,
    deviceId: FITFAAT_CONFIG.deviceId,
    doorQrCode: isAdmin || isDisplayKiosk ? doorQrCode : undefined,
    hasRemoteUnlockApi,
    logs: isAdmin ? logs.slice(0, 30) : [],
  });
}

export async function POST(req: NextRequest) {
  try {
    const cookieEmail = req.cookies.get("esz_student_email")?.value;
    const cookieSession =
      req.cookies.get("esz_student_session")?.value || req.cookies.get("auth_token")?.value;

    const body = await req.json();
    const { scannedQr, bookingRef } = body as { scannedQr?: string; bookingRef?: string };

    const studentEmail = cookieEmail ? decodeURIComponent(cookieEmail).trim().toLowerCase() : "";
    if (!studentEmail && !cookieSession) {
      return NextResponse.json(
        {
          success: false,
          error: "UNAUTHORIZED",
          message: "Please log in to your student account before scanning the door QR code.",
        },
        { status: 401 }
      );
    }

    if (!scannedQr || !scannedQr.trim()) {
      return NextResponse.json(
        {
          success: false,
          error: "MISSING_QR",
          message: "No QR code detected. Point your camera at the entrance door QR code.",
        },
        { status: 400 }
      );
    }

    let expectedMachineQr = process.env.DOOR_MACHINE_QR_CODE || "ESZ-DOOR-SDE7261100184";
    let doorUnlockApiUrl = process.env.FITFAAT_DOOR_UNLOCK_URL || "";

    const mongoOk = await isMongoAvailable();
    if (mongoOk) {
      const settings = await AdminSettings.findOne().lean();
      if (settings?.doorQrCode) expectedMachineQr = settings.doorQrCode;
      if (settings?.doorUnlockApiUrl) doorUnlockApiUrl = settings.doorUnlockApiUrl;
    }

    if (!normalizeQrMatch(scannedQr, expectedMachineQr)) {
      return NextResponse.json(
        {
          success: false,
          error: "INVALID_MACHINE_QR",
          message:
            "Unrecognized QR code. Please scan the official Elite Study Zone entrance QR displayed at the door.",
        },
        { status: 400 }
      );
    }

    // Find student's confirmed paid booking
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
      fitfaatUserId?: string;
    } | null = null;

    if (mongoOk && studentEmail) {
      const query: Record<string, unknown> = {
        userEmail: studentEmail,
        status: "confirmed",
      };
      if (bookingRef) {
        query.bookingRef = bookingRef;
      }
      const doc = await Booking.findOne(query).sort({ createdAt: -1 }).lean();
      if (doc) {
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
          fitfaatUserId: doc.fitfaatUserId,
        };
      }
    }

    // Fallback to in-memory BookingEngine if MongoDB unavailable or record only in engine
    if (!matchedBooking && studentEmail) {
      const engineReqs = BookingEngine.getAllRequests().filter(
        (r) =>
          r.status === "approved" &&
          (r.userId.toLowerCase() === studentEmail ||
            String((r as any).userEmail || "").toLowerCase() === studentEmail) &&
          (!bookingRef || r.requestNumber === bookingRef || r.id === bookingRef)
      );
      if (engineReqs.length > 0) {
        const latest = engineReqs[0] as any;
        matchedBooking = {
          bookingRef: latest.requestNumber || latest.id,
          userName: latest.userName || "Scholar",
          userEmail: studentEmail,
          userPhone: latest.userPhone || "",
          seatId: latest.seatId,
          seatLabel: latest.seatLabel || latest.seatId,
          startDate: latest.startDate,
          endDate: latest.endDate,
          hours: latest.hours,
          startHour: latest.startHour,
          dailySlot: latest.dailySlot,
        };
      }
    }

    if (!matchedBooking) {
      return NextResponse.json(
        {
          success: false,
          error: "NO_CONFIRMED_BOOKING",
          message:
            "QR Door Access Locked: No confirmed paid booking found for your account right now.",
        },
        { status: 403 }
      );
    }

    // Strict IST Time-Window Validation
    const windowCheck = evaluateBookingTimeWindow({
      startDate: matchedBooking.startDate,
      endDate: matchedBooking.endDate,
      hours: matchedBooking.hours,
      startHour: matchedBooking.startHour,
      dailySlot: matchedBooking.dailySlot,
    });

    if (!windowCheck.isActiveNow) {
      return NextResponse.json(
        {
          success: false,
          error: "OUTSIDE_TIME_WINDOW",
          windowStatus: windowCheck,
          message: `QR Access Blocked: ${windowCheck.reason}`,
        },
        { status: 403 }
      );
    }

    // Trigger external FitFaat / hardware Door Unlock endpoint if configured
    let hardwareRelayTriggered = false;
    let relayMessage = "";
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
            ScannedQr: scannedQr.trim(),
            Timestamp: new Date().toISOString(),
          }),
          cache: "no-store",
        });
        hardwareRelayTriggered = relayRes.ok;
        relayMessage = relayRes.ok
          ? `Door relay triggered on ${FITFAAT_CONFIG.deviceId}.`
          : `Relay responded HTTP ${relayRes.status}.`;
      } catch (relayErr) {
        relayMessage =
          relayErr instanceof Error ? relayErr.message : "Door relay request failed.";
      }
    }

    // Record QR Door scan in MongoDB + memory logs
    const nowIso = new Date().toISOString();
    const numericRef = parseInt(matchedBooking.bookingRef.replace(/\D/g, "").slice(-6) || "1001", 10);
    if (mongoOk) {
      try {
        await BiometricPunchLog.create({
          pin: Number.isNaN(numericRef) ? 1001 : numericRef,
          userName: matchedBooking.userName,
          seatId: matchedBooking.seatLabel || matchedBooking.seatId,
          type: "IN",
          terminal: `QR Door Scanner (${FITFAAT_CONFIG.deviceId})`,
          timestamp: new Date(),
          matchedScore: 100,
          verifyMode: 4, // 4 = QR Scanner
        });
      } catch (logErr) {
        console.warn("[Door QR Log] Save warning:", logErr);
      }
    }

    recentQrDoorLogs.unshift({
      id: `qr-${Date.now()}`,
      userName: matchedBooking.userName,
      userEmail: matchedBooking.userEmail,
      seatId: matchedBooking.seatLabel || matchedBooking.seatId,
      bookingRef: matchedBooking.bookingRef,
      action: hardwareRelayTriggered ? "QR Scan → Door Unlocked" : "QR Scan Verified",
      method: "Time-Slot QR Scanner",
      terminal: `Door Scanner (${FITFAAT_CONFIG.deviceId})`,
      timestamp: new Date(nowIso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
      hardwareRelayTriggered,
    });
    if (recentQrDoorLogs.length > 50) recentQrDoorLogs.length = 50;

    return NextResponse.json({
      success: true,
      unlocked: true,
      hardwareRelayTriggered,
      bookingRef: matchedBooking.bookingRef,
      seatLabel: matchedBooking.seatLabel || matchedBooking.seatId,
      windowLabel: windowCheck.windowLabel,
      message: hardwareRelayTriggered
        ? `Door unlocked for ${matchedBooking.seatLabel}! Welcome to Elite Study Zone.`
        : `QR Scan Verified for ${matchedBooking.seatLabel} (${windowCheck.windowLabel}). ${
            relayMessage || "Check-in logged; awaiting hardware Door Unlock API URL from FitFaat team."
          }`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "QR verification failed";
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR", message: msg }, { status: 500 });
  }
}
