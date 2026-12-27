import { NextRequest, NextResponse } from "next/server";
import { BookingEngine } from "@/lib/booking/bookingEngine";
import { NotificationService } from "@/lib/notifications/notificationService";
import { sendBookingConfirmationEmail } from "@/lib/mailer";
import { sendWhatsAppBookingPass } from "@/lib/whatsapp";
import { syncStudentWithFitFaat } from "@/lib/fitfaat";
import { validateSplitSessions, type BookingMode, type SplitSession } from "@/lib/booking/splitSessions";

// Simple per-seat in-process mutex to prevent concurrent double-booking race conditions
const seatBookingLocks = new Map<string, Promise<unknown>>();
async function withSeatLock<T>(seatKey: string, fn: () => Promise<T>): Promise<T> {
  const prev = seatBookingLocks.get(seatKey) || Promise.resolve();
  let release!: () => void;
  const next = new Promise<void>((res) => {
    release = res;
  });
  seatBookingLocks.set(seatKey, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (seatBookingLocks.get(seatKey) === next) {
      seatBookingLocks.delete(seatKey);
    }
  }
}
import { bookingsFixture } from "@/fixtures";
import { getIstDateAndHour, getIstNowDetails, normalizeSeatId } from "@/lib/dateUtils";
import { generateCustomerQrToken } from "@/lib/qr/qrToken";
import { getLiveSeatsAvailability } from "@/lib/booking/seatAvailabilityServer";
import { validateUpiUtrFormat } from "@/lib/payments/utrValidation";
import { TEST_101_PASS, isTest101Active } from "@/lib/testPass101";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId") || "usr_sterling_01";

    // 1. Release expired holds first
    BookingEngine.releaseExpiredHolds();

    // 2. Fetch engine allocations & requests (case-insensitive email/userId match)
    const userLower = userId.trim().toLowerCase();
    const engineAllocs = BookingEngine.getAllAllocations().filter(
      (a) => (a.userId || "").trim().toLowerCase() === userLower
    );
    const engineReqs = BookingEngine.getAllRequests().filter(
      (r: any) =>
        (r.userId || "").trim().toLowerCase() === userLower ||
        (r.userEmail || "").trim().toLowerCase() === userLower
    );

    // Also include persistent MongoDB bookings (with Door PIN & FitFaat sync metadata)
    let mongoBookings: any[] = [];
    try {
      const { isMongoAvailable } = await import("@/lib/hybridDb");
      if (await isMongoAvailable()) {
        const { Booking } = await import("@/models/Booking");
        const docs = await Booking.find({
          $or: [{ userEmail: userLower }, { userId }, { userId: userLower }],
        })
          .sort({ createdAt: -1 })
          .lean();

        mongoBookings = docs.map((b: any) => {
          if (b.status === "confirmed" && !b.qrPassToken) {
            b.qrPassToken = generateCustomerQrToken({
              bookingRef: b.bookingRef,
              userEmail: b.userEmail,
              seatId: b.seatId,
              startDate: new Date(b.startDate).toISOString().split("T")[0],
              endDate: new Date(b.endDate).toISOString().split("T")[0],
            });
          }
          return b;
        });
      }
    } catch {}

    // Merge engine requests + active allocations that are not yet in mongoBookings (ensures Student Dashboard updates immediately upon Admin Approval even without MongoDB)
    const seenRefs = new Set(mongoBookings.map((b: any) => b.bookingRef));
    const mergedBookings = [...mongoBookings];

    for (const r of engineReqs as any[]) {
      const ref = r.requestNumber || r.id;
      if (!ref || seenRefs.has(ref)) continue;
      seenRefs.add(ref);

      const alloc: any = engineAllocs.find(
        (a) => a.bookingRequestId === r.id || a.bookingRequestId === ref
      );
      const isConfirmed = r.status === "approved" || alloc?.status === "active";
      const isCancelled = r.status === "rejected" || r.status === "cancelled";
      const emailForQr = (r.userEmail || r.userId || userId || "student@elitestudyzone.in").toLowerCase();
      const startStr = (r.startDate || "").slice(0, 10);
      const endStr = (r.endDate || r.startDate || "").slice(0, 10);
      const doorPin = isConfirmed ? (r.doorPin || alloc?.passCode || ref) : "";
      const qrPassToken = isConfirmed
        ? r.qrPassToken ||
          alloc?.qrPassToken ||
          generateCustomerQrToken({
            bookingRef: ref,
            userEmail: emailForQr,
            seatId: r.seatId || "seat-04",
            startDate: startStr,
            endDate: endStr,
          })
        : "";

      mergedBookings.push({
        _id: ref,
        bookingRef: ref,
        userId: emailForQr,
        userName: r.userName || "Scholar",
        userEmail: emailForQr,
        userPhone: r.userPhone || "",
        seatId: r.seatId || "seat-04",
        seatLabel: r.seatLabel || r.seatId || "Workstation Desk",
        lockerLabel: r.lockerLabel || "None",
        tierName: r.planId || "Workstation Session",
        hours: Number(r.hours || 2),
        startHour: r.startHour ?? null,
        dailySlot: r.dailySlot || "",
        startDate: startStr,
        endDate: endStr,
        status: isConfirmed ? "confirmed" : isCancelled ? "cancelled" : "pending",
        amountPaise: r.totalPricePaise || 9900,
        utrNumber: r.utrNumber || "",
        doorPin,
        biometricPassCode: doorPin,
        qrPassToken,
        fitfaatUserId: r.fitfaatUserId || "",
        fitfaatQrUrl: isConfirmed ? (r.fitfaatQrUrl || alloc?.fitfaatQrUrl || "") : "",
        fitfaatCodeEssl: isConfirmed ? (r.fitfaatCodeEssl || alloc?.fitfaatCodeEssl || "") : "",
        createdAt: r.createdAt || new Date().toISOString(),
        updatedAt: r.updatedAt || new Date().toISOString(),
      });
    }

    if (userLower === TEST_101_PASS.email && !seenRefs.has(TEST_101_PASS.bookingRef)) {
      const test101Active = await isTest101Active();
      mergedBookings.unshift({
        _id: TEST_101_PASS.bookingRef,
        bookingRef: TEST_101_PASS.bookingRef,
        userId: TEST_101_PASS.email,
        userName: TEST_101_PASS.name,
        userEmail: TEST_101_PASS.email,
        userPhone: TEST_101_PASS.phone,
        seatId: TEST_101_PASS.seatId,
        seatLabel: TEST_101_PASS.seatLabel,
        lockerLabel: "None",
        tierName: "Unlimited Test 101 Pass (No Time Limit)",
        hours: 24,
        startHour: null,
        dailySlot: "24/7 Open Testing (Valid Until Disbanded)",
        startDate: "2026-12-09",
        endDate: "2099-12-31",
        status: test101Active ? "confirmed" : "cancelled",
        amountPaise: 0,
        utrNumber: "TEST-101-OPEN",
        doorPin: TEST_101_PASS.accessCode,
        biometricPassCode: TEST_101_PASS.accessCode,
        qrPassToken: TEST_101_PASS.codeEssl,
        fitfaatUserId: TEST_101_PASS.fitfaatUserId,
        fitfaatQrUrl: TEST_101_PASS.qrUrl,
        fitfaatCodeEssl: TEST_101_PASS.codeEssl,
        createdAt: "2026-12-09T13:30:00.000Z",
        updatedAt: new Date().toISOString(),
      });
    }

    const totalConfirmedHours = mergedBookings
      .filter((b: any) => b.status === "confirmed")
      .reduce((sum: number, b: any) => sum + Number(b.hours || 2), 0);

    // 3. Queue any upcoming membership ending reminders if ending in <= 3 days
    NotificationService.queueMembershipEndingReminders(
      engineAllocs.map((a) => ({
        id: a.id,
        userId: a.userId,
        seatId: a.seatId,
        endDate: a.endDate,
        userName: "Active Scholar",
        userEmail: userId.includes("@") ? userId : "scholar@elitestudyzone.in",
      }))
    );

    // 4. Fetch durable notification records
    const notifications = NotificationService.getNotificationsForUser(userId);

    return NextResponse.json({
      success: true,
      userId,
      allocations: engineAllocs,
      requests: engineReqs,
      bookings: mergedBookings,
      totalConfirmedHours,
      notifications,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const booking = await req.json();

    const { todayStr, currentHour, currentMinute } = getIstNowDetails();
    const bookingStartDate = booking.startDate || todayStr;

    // Strict validation: Reject past dates
    if (bookingStartDate < todayStr) {
      return NextResponse.json(
        { error: "Cannot book for past dates. Please select today or a future date." },
        { status: 400 }
      );
    }

    // Strict validation: Reject past hours (allow 25-min grace for in-progress checkout of current hour)
    if (bookingStartDate === todayStr && booking.startHour !== undefined && booking.startHour !== null) {
      const selectedStartHour = Number(booking.startHour);
      if (selectedStartHour < currentHour || (selectedStartHour === currentHour && currentMinute > 25)) {
        return NextResponse.json(
          {
            error: `Same-day booking restriction: Current time is ${currentHour}:${String(currentMinute).padStart(2, "0")} IST. Please choose an upcoming slot.`,
          },
          { status: 400 }
        );
      }
    }

    // Extract student email from cookie or booking payload
    const cookieEmail = req.cookies.get("esz_student_email")?.value;
    const cookieName = req.cookies.get("esz_student_name")?.value;
    const cookiePin = req.cookies.get("esz_student_pin")?.value;

    const email = booking.email || (cookieEmail ? decodeURIComponent(cookieEmail) : null);
    const name = booking.name || (cookieName ? decodeURIComponent(cookieName) : "Scholar");
    const doorPin = booking.doorPin || cookiePin || "394821";
    const phone = booking.phone || req.cookies.get("esz_student_phone")?.value || "";
    const cleanPhoneDigits = String(phone).replace(/\D/g, "").slice(-10);
    if (cleanPhoneDigits.length !== 10) {
      return NextResponse.json(
        {
          success: false,
          error: "PHONE_REQUIRED",
          message: "A valid 10-digit WhatsApp/mobile number is required for FitFaat & Door QR pass generation.",
        },
        { status: 400 }
      );
    }

    const rawUtr = String(booking.utrNumber || "").trim();
    if (rawUtr) {
      const utrCheck = validateUpiUtrFormat(rawUtr);
      if (!utrCheck.valid) {
        return NextResponse.json(
          {
            success: false,
            error: "INVALID_UTR",
            message: utrCheck.error || "Invalid 12-digit UPI UTR reference.",
          },
          { status: 400 }
        );
      }
      const reqIdCandidate = booking.bookingRef || booking.id || "";
      const dupUtr = BookingEngine.getAllRequests().find(
        (r: any) =>
          r.utrNumber === utrCheck.cleanUtr &&
          r.id !== reqIdCandidate &&
          r.requestNumber !== reqIdCandidate &&
          r.status !== "rejected" &&
          r.status !== "cancelled"
      );
      if (dupUtr) {
        return NextResponse.json(
          {
            success: false,
            error: "DUPLICATE_UTR",
            message: "This 12-digit UPI UTR reference was already submitted for another booking.",
          },
          { status: 409 }
        );
      }
    }
    const isPendingAdminApproval =
      booking.paymentStatus === "awaiting_verification" ||
      booking.requestStatus === "pending_approval" ||
      booking.passCode === "Pending Admin Approval" ||
      booking.doorPin === "Pending Admin Approval";

    const bookingRef = booking.bookingRef || booking.id || `ESZ-${Date.now()}`;
    const bookingHours = Number(booking.hours || 2);
    const bookingMode: BookingMode = booking.bookingMode === "split" ? "split" : "continuous";
    let validatedSplitSessions: SplitSession[] = [];
    let resolvedDailySlot = String(booking.dailySlot || "");
    let resolvedStartHour = booking.startHour !== undefined && booking.startHour !== null ? Number(booking.startHour) : undefined;

    if (bookingMode === "split") {
      const splitCheck = validateSplitSessions({
        sessions: Array.isArray(booking.splitSessions) ? booking.splitSessions : [],
        expectedTotalHours: bookingHours,
        isToday: bookingStartDate === todayStr,
        currentHour,
      });
      if (!splitCheck.valid) {
        return NextResponse.json(
          {
            success: false,
            error: "INVALID_SPLIT_SESSIONS",
            message: splitCheck.error || "Invalid split session configuration.",
          },
          { status: 400 }
        );
      }
      validatedSplitSessions = splitCheck.sessions;
      resolvedStartHour = validatedSplitSessions[0].startHour;
      resolvedDailySlot = `Split: ${splitCheck.summaryLabel}`;
    }

    const requestedSeatNorm = normalizeSeatId(booking.seatId || "seat-04");
    const amountPaise = Math.round(parseFloat(booking.totalPriceRupees || "99") * 100);
    const qrPassToken = isPendingAdminApproval
      ? ""
      : generateCustomerQrToken({
          bookingRef,
          userEmail: email || "student@elitestudyzone.in",
          seatId: booking.seatId || "desk-04",
          startDate: bookingStartDate,
          endDate: booking.endDate || bookingStartDate,
        });

    // Prevent concurrent double-booking for the same seat & overlapping date/session window
    const lockResult = await withSeatLock(requestedSeatNorm, async () => {
      const liveSeats = await getLiveSeatsAvailability({
        startDate: bookingStartDate,
        endDate: booking.endDate || bookingStartDate,
        hours: bookingHours,
        startHour: resolvedStartHour ?? null,
        dailySlot: resolvedDailySlot,
        splitSessions: validatedSplitSessions.length > 0 ? validatedSplitSessions : undefined,
        excludeBookingRef: bookingRef,
      });
      const conflictSeat = liveSeats.find((s) => s.seat.id === requestedSeatNorm);
      if (conflictSeat && (conflictSeat.status === "unavailable" || conflictSeat.status === "temporarily_held")) {
        return {
          conflict: true as const,
          message: `${conflictSeat.seat.name} is already booked or held for one or more selected sessions (${conflictSeat.statusMessage || "frozen"}). Please select another open workstation or adjust your session times.`,
        };
      }

      // 1. Register into BookingEngine queue atomically inside the seat lock
      BookingEngine.addPendingUtrBooking({
        id: booking.id || bookingRef,
        requestNumber: bookingRef,
        userId: email || "student",
        userName: name,
        userEmail: email || "",
        userPhone: phone,
        seatId: booking.seatId || "desk-04",
        seatLabel: booking.seatLabel || "Dedicated Workstation",
        lockerLabel: booking.lockerLabel || "None",
        planId: booking.tierName || "One Visit Plan",
        hours: bookingHours,
        startHour: resolvedStartHour,
        dailySlot: resolvedDailySlot,
        bookingMode,
        splitSessions: validatedSplitSessions,
        startDate: bookingStartDate,
        endDate: booking.endDate || bookingStartDate,
        totalPricePaise: amountPaise,
        utrNumber: booking.utrNumber || "",
      });

      return { conflict: false as const };
    });

    if (lockResult.conflict) {
      return NextResponse.json(
        {
          success: false,
          error: "SEAT_FROZEN",
          message: lockResult.message,
        },
        { status: 409 }
      );
    }

    // Persist booking record directly in MongoDB dataset immediately
    let existingFitFaatUserId = "";
    try {
      const { isMongoAvailable, findUserByEmail } = await import("@/lib/hybridDb");
      if (await isMongoAvailable()) {
        const { Booking } = await import("@/models/Booking");
        const dbUser: any = email ? await findUserByEmail(email) : null;
        existingFitFaatUserId = dbUser?.fitfaatUserId || "";
        await Booking.findOneAndUpdate(
          { bookingRef },
          {
            bookingRef,
            userId: dbUser?._id || email || "student",
            userName: name,
            userEmail: email || "student@elitestudyzone.in",
            userPhone: phone,
            seatId: booking.seatId || "desk-04",
            seatLabel: booking.seatLabel || "Dedicated Workstation",
            lockerLabel: booking.lockerLabel || "None",
            tierName: booking.tierName || "One Visit Plan",
            hours: bookingHours,
            startHour: resolvedStartHour ?? null,
            dailySlot: resolvedDailySlot,
            bookingMode,
            splitSessions: validatedSplitSessions,
            startDate: new Date(bookingStartDate),
            endDate: new Date(booking.endDate || bookingStartDate),
            status: isPendingAdminApproval ? "pending" : "confirmed",
            amountPaise,
            utrNumber: booking.utrNumber || "",
            doorPin: isPendingAdminApproval ? "" : doorPin,
            biometricPassCode: isPendingAdminApproval ? "" : doorPin,
            qrPassToken,
            fitfaatUserId: existingFitFaatUserId,
            fitfaatSyncStatus: "pending",
          },
          { upsert: true, new: true }
        );
      }
    } catch (mongoSaveErr) {
      console.warn("[Bookings API] MongoDB save error:", mongoSaveErr);
    }

    // 2. If awaiting admin verification: Do NOT dispatch Door PIN or sync FitFaat yet!
    // The PIN will be generated and dispatched ONLY when the admin approves the request.
    if (isPendingAdminApproval) {
      return NextResponse.json({
        success: true,
        booking,
        status: "pending_approval",
        message: "Payment reference submitted successfully and stored in database. Waiting for admin approval.",
      });
    }

    const qrGeneratedAt = new Date();
    let fitfaatQrUrl = "";
    let fitfaatCodeEssl = "";

    // Sync with FitFaat first so the official Code_ESSL_QRCodeUrl (eSSL machine QR) is included in Email, WhatsApp & Dashboard
    if (phone) {
      try {
        const fitRes = await syncStudentWithFitFaat({
          name,
          mobile: phone,
          email: email || "",
          biometricPin: doorPin,
          qrPassToken,
          planDuration: booking.tierName,
          hours: bookingHours,
          seatId: booking.seatId,
          lockerId: booking.lockerLabel !== "None" ? booking.lockerLabel : undefined,
          startDate: bookingStartDate,
          startHour: booking.startHour !== undefined ? Number(booking.startHour) : undefined,
          dailySlot: booking.dailySlot || "",
          amountRupees: booking.totalPriceRupees || "99",
          existingFitFaatUserId,
        });
        fitfaatQrUrl = fitRes.fitfaatQrCodeUrl || "";
        fitfaatCodeEssl = fitRes.codeEssl || "";

        // Always persist QR pass, Door PIN & FitFaat Code_ESSL into BookingEngine immediately
        // so /dashboard, /admin & /api/door/verify-qr recognize every instant-paid user's QR
        BookingEngine.markRequestApprovedMetadata(bookingRef, {
          qrPassToken,
          fitfaatQrUrl,
          fitfaatCodeEssl,
          fitfaatUserId: fitRes.fitfaatUserId || existingFitFaatUserId || "",
          doorPin,
        });

        const { isMongoAvailable } = await import("@/lib/hybridDb");
        if (await isMongoAvailable()) {
          const { Booking } = await import("@/models/Booking");
          await Booking.findOneAndUpdate(
            { bookingRef },
            {
              fitfaatUserId: fitRes.fitfaatUserId || existingFitFaatUserId,
              fitfaatCodeEssl,
              fitfaatQrUrl,
              fitfaatMembershipId: fitRes.fitfaatMembershipId ?? null,
              fitfaatMembershipHoursId: fitRes.fitfaatMembershipHoursId ?? null,
              fitfaatSeatId: fitRes.fitfaatSeatId ?? null,
              fitfaatLockerId: fitRes.fitfaatLockerId ?? null,
              fitfaatSyncStatus: fitRes.syncStatus,
              fitfaatSyncMessage: fitRes.message,
            }
          );
        }
      } catch (e) {
        console.warn("[FitFaat] Booking sync error:", e);
        BookingEngine.markRequestApprovedMetadata(bookingRef, {
          qrPassToken,
          doorPin,
        });
      }
    } else {
      BookingEngine.markRequestApprovedMetadata(bookingRef, {
        qrPassToken,
        doorPin,
      });
    }

    // 3. If pre-approved / instant walk-in: Dispatch immediately
    if (email && email.includes("@")) {
      sendBookingConfirmationEmail({
        to: email,
        name,
        bookingRef,
        seatLabel: booking.seatLabel || "Dedicated Workstation",
        roomName: booking.roomName || "Main Study Sanctuary",
        timeSlotOrDuration: booking.tierName || "Custom Study Session",
        startDate: bookingStartDate,
        endDate: booking.endDate,
        hours: bookingHours,
        startHour: resolvedStartHour,
        dailySlot: resolvedDailySlot,
        splitSessions: validatedSplitSessions.length > 0 ? validatedSplitSessions : undefined,
        qrGeneratedAt,
        amountRupees: booking.totalPriceRupees || "99.00",
        doorPin,
        qrPassToken,
        qrImageUrlOverride: fitfaatQrUrl || undefined,
      }).catch((e) => console.warn("[Booking Dispatch] Email dispatch error:", e));
    }

    if (phone) {
      sendWhatsAppBookingPass({
        phone,
        name,
        passCode: doorPin,
        qrPassToken,
        qrImageUrlOverride: fitfaatQrUrl || undefined,
        seatOrPass: booking.seatLabel || "Dedicated Workstation",
        slotOrDates: `${booking.startDate || ""} to ${booking.endDate || ""}`,
        startDate: bookingStartDate,
        endDate: booking.endDate || bookingStartDate,
        hours: bookingHours,
        startHour: resolvedStartHour,
        dailySlot: resolvedDailySlot,
        splitSessions: validatedSplitSessions.length > 0 ? validatedSplitSessions : undefined,
        qrGeneratedAt,
        amountRupees: String(booking.totalPriceRupees || "99.00"),
      }).catch((e) => console.warn("[WhatsApp] Booking pass dispatch error:", e));
    }

    return NextResponse.json({ success: true, booking });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
