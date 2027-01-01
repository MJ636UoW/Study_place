import { type NextRequest, NextResponse } from "next/server";
import { AdminService } from "@/lib/admin/adminService";
import { BookingEngine } from "@/lib/booking/bookingEngine";
import { isMongoAvailable, upsertUserAccount } from "@/lib/hybridDb";
import { generateCustomerQrToken } from "@/lib/qr/qrToken";
import { Booking } from "@/models/Booking";
import { sendBookingConfirmationEmail } from "@/lib/mailer";
import { sendWhatsAppBookingPass } from "@/lib/whatsapp";

function isAuthorizedAdmin(request: NextRequest): boolean {
  if (AdminService.verifyAdminAuth(request.headers)) return true;
  return request.cookies.get("esz_admin_session")?.value === "active_token_9842";
}

export async function GET(request: NextRequest) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json(
      { success: false, error: "UNAUTHORIZED", message: "Curatorial administrative authentication required." },
      { status: 401 }
    );
  }

  const searchParams = request.nextUrl.searchParams;
  const date = searchParams.get("date") || "2026-10-25";

  const reservedSeats = AdminService.getReservedSeatsForDate(date);
  const upcomingEndings = AdminService.getUpcomingEndings(7, date);
  const financial = AdminService.getFinancialBreakdown();

  return NextResponse.json({
    success: true,
    date,
    reservedSeats,
    upcomingEndings,
    financial,
  });
}

export async function POST(request: NextRequest) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json(
      { success: false, error: "UNAUTHORIZED", message: "Curatorial administrative authentication required." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const { action, staffId = "staff_curator_1" } = body;

    if (action === "walk-in") {
      const { seatId, userId, guestName, startDate, endDate } = body;
      if (!seatId || !userId || !startDate || !endDate) {
        return NextResponse.json(
          { success: false, error: "VALIDATION_ERROR", message: "Missing required walk-in fields." },
          { status: 400 }
        );
      }
      const result = await AdminService.createWalkIn({
        seatId,
        userId,
        guestName: guestName || "Walk-in Scholar",
        startDate,
        endDate,
        staffId,
      });
      return NextResponse.json(result, { status: result.success ? 200 : 400 });
    }

    if (action === "cash-payment") {
      const { bookingRequestId, receiptRef, notes, amountPaise } = body;
      if (!bookingRequestId || !receiptRef || !amountPaise) {
        return NextResponse.json(
          { success: false, error: "VALIDATION_ERROR", message: "Missing required cash payment fields." },
          { status: 400 }
        );
      }
      const result = await AdminService.recordCashPayment({
        bookingRequestId,
        staffId,
        receiptRef,
        notes: notes || "Cash collected at front loggia desk",
        amountPaise,
      });
      return NextResponse.json(result, { status: result.success ? 200 : 400 });
    }

    if (action === "cancel") {
      const { bookingId, effectiveDate, reason } = body;
      if (!bookingId || !effectiveDate) {
        return NextResponse.json(
          { success: false, error: "VALIDATION_ERROR", message: "bookingId and effectiveDate are required." },
          { status: 400 }
        );
      }
      const result = AdminService.cancelBookingWithEffectiveDate({
        bookingId,
        effectiveDate,
        staffId,
        reason: reason || "Administrative cancellation",
      });
      return NextResponse.json(result, { status: result.success ? 200 : 400 });
    }

    if (action === "attendance") {
      const { allocationId, status } = body;
      if (!allocationId || !status) {
        return NextResponse.json(
          { success: false, error: "VALIDATION_ERROR", message: "allocationId and status are required." },
          { status: 400 }
        );
      }
      const result = AdminService.recordAttendance(allocationId, status, staffId);
      return NextResponse.json(result, { status: 200 });
    }

    if (action === "provision-member-booking") {
      const {
        bookingRef,
        userName,
        userEmail,
        userPhone = "",
        password,
        seatId,
        seatLabel,
        lockerLabel = "",
        tierName = "MONTH Plan (Monthly 15 hour)",
        hours = 15,
        startHour = 8,
        dailySlot = "08:00 AM — 11:00 PM (15 hrs daily)",
        startDate,
        endDate,
        amountPaise = 100,
        utrNumber = "FITFAAT15H01",
        doorPin = "150209",
        fitfaatUserId = "",
        fitfaatCodeEssl = "",
        fitfaatQrUrl = "",
        fitfaatMembershipId = 14394,
        fitfaatMembershipHoursId = 9,
        fitfaatSeatId = 4,
        fitfaatLockerId = null,
        fitfaatSyncMessage = "",
      } = body;

      if (!bookingRef || !userName || !userEmail || !seatId || !startDate || !endDate) {
        return NextResponse.json(
          { success: false, error: "VALIDATION_ERROR", message: "Missing required provision fields." },
          { status: 400 }
        );
      }

      const cleanEmail = String(userEmail).trim().toLowerCase();
      const qrPassToken = generateCustomerQrToken({
        bookingRef,
        userEmail: cleanEmail,
        seatId,
        startDate,
        endDate,
      });

      const { mongoUserId, persistedMongo: userMongoOk } = await upsertUserAccount({
        name: String(userName).trim(),
        email: cleanEmail,
        password: password ? String(password) : undefined,
        phone: String(userPhone || ""),
        allottedHours: Number(hours),
        deskNumber: seatId,
        lockerNumber: lockerLabel || "",
        biometricPin: String(doorPin),
        hasPaidRegistrationFee: true,
        membershipTier: String(tierName).toLowerCase().includes("month") ? "monthly" : "hourly",
        fitfaatUserId: fitfaatUserId ? String(fitfaatUserId) : undefined,
      });

      let persistedMongo = userMongoOk;

      if (await isMongoAvailable()) {
        await Booking.findOneAndUpdate(
          { bookingRef },
          {
            $set: {
              bookingRef,
              userId: mongoUserId,
              userName: String(userName).trim(),
              userEmail: cleanEmail,
              userPhone: String(userPhone || ""),
              seatId,
              seatLabel: seatLabel || seatId,
              lockerLabel: lockerLabel || "",
              tierName,
              hours: Number(hours),
              startHour: Number(startHour),
              dailySlot,
              startDate: new Date(`${startDate}T00:00:00.000Z`),
              endDate: new Date(`${endDate}T00:00:00.000Z`),
              status: "confirmed",
              amountPaise: Number(amountPaise),
              utrNumber,
              doorPin: String(doorPin),
              biometricPassCode: fitfaatCodeEssl || String(doorPin),
              qrPassToken,
              fitfaatUserId: String(fitfaatUserId || ""),
              fitfaatCodeEssl: String(fitfaatCodeEssl || ""),
              fitfaatQrUrl: String(fitfaatQrUrl || ""),
              fitfaatMembershipId: Number(fitfaatMembershipId),
              fitfaatMembershipHoursId: Number(fitfaatMembershipHoursId),
              fitfaatSeatId: Number(fitfaatSeatId),
              fitfaatLockerId: fitfaatLockerId ?? null,
              fitfaatSyncStatus: fitfaatCodeEssl ? "synced" : "pending",
              fitfaatSyncMessage:
                fitfaatSyncMessage || `FitFaat UserId ${fitfaatUserId} • QR ${fitfaatCodeEssl}`,
            },
          },
          { upsert: true, new: true }
        );
        persistedMongo = true;
      }

      BookingEngine.addPendingUtrBooking({
        id: bookingRef,
        requestNumber: bookingRef,
        userId: cleanEmail,
        userName: String(userName).trim(),
        userEmail: cleanEmail,
        userPhone: String(userPhone || ""),
        seatId,
        seatLabel: seatLabel || seatId,
        lockerLabel: lockerLabel || "None",
        planId: tierName,
        hours: Number(hours),
        startHour: Number(startHour),
        dailySlot,
        startDate,
        endDate,
        totalPricePaise: Number(amountPaise),
        utrNumber,
      });
      BookingEngine.markRequestApprovedMetadata(bookingRef, {
        qrPassToken,
        fitfaatQrUrl: String(fitfaatQrUrl || ""),
        fitfaatCodeEssl: String(fitfaatCodeEssl || ""),
        fitfaatUserId: String(fitfaatUserId || ""),
        doorPin: String(doorPin),
      });

      return NextResponse.json(
        {
          success: true,
          persistedMongo,
          bookingRef,
          mongoUserId,
          qrPassToken,
          fitfaatCodeEssl,
          fitfaatQrUrl,
        },
        { status: 200 }
      );
    }

    if (action === "cancel-booking") {
      const { bookingRef, reason = "Cancelled by administrator" } = body;
      if (!bookingRef) {
        return NextResponse.json({ success: false, error: "bookingRef is required." }, { status: 400 });
      }
      const mem = BookingEngine.getAllRequests().find(
        (r: any) => r.requestNumber === bookingRef || r.id === bookingRef
      ) as any;
      if (mem) {
        mem.status = "cancelled";
        mem.updatedAt = new Date().toISOString();
      }
      if (await isMongoAvailable()) {
        await Booking.findOneAndUpdate({ bookingRef }, { $set: { status: "cancelled" } });
      }
      AdminService.logAuditEvent({
        actorId: staffId,
        staffName: staffId,
        action: "BOOKING_CANCELLED",
        resourceType: "seat_allocation",
        resourceId: bookingRef,
        details: { bookingRef, qrRevoked: true },
        reason,
      });
      return NextResponse.json({
        success: true,
        bookingRef,
        status: "cancelled",
        message: `Booking ${bookingRef} cancelled and QR access immediately revoked.`,
      });
    }

    if (action === "reissue-qr") {
      const { bookingRef } = body;
      if (!bookingRef) {
        return NextResponse.json({ success: false, error: "bookingRef is required." }, { status: 400 });
      }
      let target: any = BookingEngine.getAllRequests().find(
        (r: any) => r.requestNumber === bookingRef || r.id === bookingRef
      );
      if (!target && (await isMongoAvailable())) {
        const doc = await Booking.findOne({ bookingRef }).lean();
        if (doc) {
          target = {
            requestNumber: doc.bookingRef,
            userName: doc.userName,
            userEmail: doc.userEmail,
            userPhone: doc.userPhone || "",
            seatId: doc.seatId,
            seatLabel: doc.seatLabel || doc.seatId,
            planId: doc.tierName,
            hours: doc.hours,
            startHour: doc.startHour,
            dailySlot: doc.dailySlot,
            splitSessions: doc.splitSessions,
            totalPricePaise: doc.amountPaise,
            startDate: new Date(doc.startDate).toISOString().slice(0, 10),
            endDate: new Date(doc.endDate).toISOString().slice(0, 10),
            status: doc.status === "confirmed" ? "approved" : doc.status,
            fitfaatCodeEssl: doc.fitfaatCodeEssl,
            fitfaatQrUrl: doc.fitfaatQrUrl,
            doorPin: doc.doorPin,
          };
        }
      }
      if (!target) {
        return NextResponse.json({ success: false, error: "Booking not found." }, { status: 404 });
      }
      if (target.status === "cancelled" || target.status === "rejected") {
        return NextResponse.json({ success: false, error: "Cannot reissue QR for a cancelled booking." }, { status: 400 });
      }
      const qrPassToken = generateCustomerQrToken({
        bookingRef,
        userEmail: target.userEmail || target.userId || "",
        seatId: target.seatId,
        startDate: String(target.startDate || "").slice(0, 10),
        endDate: String(target.endDate || target.startDate || "").slice(0, 10),
      });
      BookingEngine.markRequestApprovedMetadata(bookingRef, {
        qrPassToken,
        fitfaatCodeEssl: target.fitfaatCodeEssl || "",
        fitfaatQrUrl: target.fitfaatQrUrl || "",
        doorPin: target.doorPin || "",
      });
      if (await isMongoAvailable()) {
        await Booking.findOneAndUpdate({ bookingRef }, { $set: { qrPassToken } });
      }
      const startDateStr = String(target.startDate || "").slice(0, 10);
      const endDateStr = String(target.endDate || target.startDate || "").slice(0, 10);
      const amountRupees = ((Number(target.totalPricePaise || 0)) / 100).toFixed(2);
      const userEmail = String(target.userEmail || target.userId || "").trim();
      const userPhone = String(target.userPhone || "").trim();
      const userName = String(target.userName || "Scholar").trim();

      let emailSent = false;
      if (userEmail.includes("@")) {
        const emRes = await sendBookingConfirmationEmail({
          to: userEmail,
          name: userName,
          bookingRef,
          seatLabel: target.seatLabel || target.seatId || "Dedicated Workstation",
          roomName: "Main Study Sanctuary",
          timeSlotOrDuration: target.planId || "Workstation Session",
          startDate: startDateStr,
          endDate: endDateStr,
          hours: target.hours,
          startHour: target.startHour !== undefined ? Number(target.startHour) : undefined,
          dailySlot: target.dailySlot || "",
          splitSessions: Array.isArray(target.splitSessions) ? target.splitSessions : undefined,
          qrGeneratedAt: new Date(),
          amountRupees,
          doorPin: target.doorPin || "",
          qrPassToken,
          qrImageUrlOverride: target.fitfaatQrUrl || undefined,
        }).catch(() => ({ success: false }));
        emailSent = Boolean(emRes?.success);
      }

      let whatsappSent = false;
      if (userPhone) {
        const waRes = await sendWhatsAppBookingPass({
          phone: userPhone,
          name: userName,
          passCode: target.doorPin || target.fitfaatCodeEssl || bookingRef,
          qrPassToken,
          qrImageUrlOverride: target.fitfaatQrUrl || undefined,
          seatOrPass: target.seatLabel || target.seatId || "Dedicated Workstation",
          slotOrDates: `${startDateStr} to ${endDateStr}`,
          startDate: startDateStr,
          endDate: endDateStr,
          hours: target.hours,
          startHour: target.startHour !== undefined ? Number(target.startHour) : undefined,
          dailySlot: target.dailySlot || "",
          qrGeneratedAt: new Date(),
          amountRupees,
        }).catch(() => ({ success: false }));
        whatsappSent = Boolean(waRes?.success);
      }

      AdminService.logAuditEvent({
        actorId: staffId,
        staffName: staffId,
        action: "QR_REISSUED",
        resourceType: "seat_allocation",
        resourceId: bookingRef,
        details: { bookingRef, qrPassToken, emailSent, whatsappSent },
      });
      return NextResponse.json({
        success: true,
        bookingRef,
        qrPassToken,
        emailSent,
        whatsappSent,
        fitfaatCodeEssl: target.fitfaatCodeEssl || "",
        fitfaatQrUrl: target.fitfaatQrUrl || "",
      });
    }

    return NextResponse.json(
      { success: false, error: "INVALID_ACTION", message: `Unknown action: ${action}` },
      { status: 400 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Booking operation failed";
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR", message }, { status: 500 });
  }
}
