import { findUserByEmail, isMongoAvailable } from "@/lib/hybridDb";
import { syncStudentWithFitFaat, type FitFaatSyncResult } from "@/lib/fitfaat";
import { sendBookingConfirmationEmail } from "@/lib/mailer";
import { sendWhatsAppBookingPass } from "@/lib/whatsapp";
import { Booking } from "@/models/Booking";
import { generateCustomerQrToken } from "@/lib/qr/qrToken";
import { BookingEngine, type ApprovedUtrBookingPayload } from "./bookingEngine";

/**
 * Server-only dispatch executed after an admin approves a submitted UPI payment booking:
 * persists User/Booking updates in MongoDB, syncs with FitFaat + eSSL Door PIN, and sends Email + WhatsApp.
 */
export async function dispatchApprovalSideEffects(payload: ApprovedUtrBookingPayload): Promise<{
  fitfaatSyncStatus: string;
  fitfaatSyncMessage?: string;
  fitfaatUserId?: string;
}> {
  const {
    bookingRef,
    userId,
    userEmail,
    userName,
    userPhone,
    seatId,
    seatLabel,
    lockerLabel,
    planId,
    hours,
    startHour,
    dailySlot,
    startDate,
    endDate,
    totalPricePaise,
    utrNumber,
    doorPin,
  } = payload;

  const amountRupees = ((totalPricePaise || 9900) / 100).toFixed(2);
  const qrPassToken = generateCustomerQrToken({
    bookingRef,
    userEmail,
    seatId,
    startDate,
    endDate,
  });

  let existingFitFaatUserId = "";
  let studentUser: any = null;
  try {
    studentUser = await findUserByEmail(userEmail);
    if (studentUser) {
      existingFitFaatUserId = studentUser.fitfaatUserId || "";
      studentUser.biometricPin = doorPin;
      studentUser.doorPin = doorPin;
      studentUser.deskNumber = seatId || "Desk-04";
      if (lockerLabel && lockerLabel !== "None") {
        studentUser.lockerNumber = lockerLabel;
      }
      studentUser.allottedHours = Math.max(Number(studentUser.allottedHours || 0), hours, 48);
    }
  } catch (err) {
    console.warn("[Admin Approval] User lookup error:", err);
  }

  let fitfaatResult: FitFaatSyncResult | null = null;
  if (userPhone) {
    try {
      fitfaatResult = await syncStudentWithFitFaat({
        name: userName,
        mobile: userPhone,
        email: userEmail,
        biometricPin: doorPin,
        qrPassToken,
        planDuration: planId,
        hours,
        seatId,
        lockerId: lockerLabel !== "None" ? lockerLabel : undefined,
        startDate,
        startHour,
        dailySlot,
        amountRupees,
        existingFitFaatUserId,
      });
    } catch (e) {
      console.warn("[Admin Approval FitFaat] Error:", e);
    }
  }

  try {
    if (studentUser && typeof studentUser.save === "function") {
      if (fitfaatResult?.fitfaatUserId) {
        studentUser.fitfaatUserId = fitfaatResult.fitfaatUserId;
        studentUser.fitfaatSyncedAt = new Date();
      }
      await studentUser.save();
    }
  } catch (userSaveErr) {
    console.warn("[Admin Approval] User save error (continuing booking persist):", userSaveErr);
  }

  // Always update in-memory engine state immediately so Student Dashboard reflects approval & QR without delay
  BookingEngine.markRequestApprovedMetadata(bookingRef, {
    qrPassToken,
    fitfaatQrUrl: fitfaatResult?.fitfaatQrCodeUrl || "",
    fitfaatCodeEssl: fitfaatResult?.codeEssl || "",
    fitfaatUserId: fitfaatResult?.fitfaatUserId || existingFitFaatUserId || "",
    doorPin,
  });

  try {
    if (await isMongoAvailable()) {
      const parsedStart = new Date(startDate);
      const parsedEnd = new Date(endDate || startDate);
      await Booking.findOneAndUpdate(
        { bookingRef },
        {
          bookingRef,
          userId: studentUser?._id || userId,
          userName,
          userEmail,
          userPhone,
          seatId,
          seatLabel,
          lockerLabel,
          tierName: planId || "Workstation Session",
          hours,
          startHour: startHour ?? null,
          dailySlot,
          startDate: Number.isNaN(parsedStart.getTime()) ? new Date() : parsedStart,
          endDate: Number.isNaN(parsedEnd.getTime()) ? new Date() : parsedEnd,
          status: "confirmed",
          amountPaise: totalPricePaise || 9900,
          utrNumber: utrNumber || "",
          doorPin,
          biometricPassCode: doorPin,
          qrPassToken,
          fitfaatUserId: fitfaatResult?.fitfaatUserId || existingFitFaatUserId || "",
          fitfaatCodeEssl: fitfaatResult?.codeEssl || "",
          fitfaatQrUrl: fitfaatResult?.fitfaatQrCodeUrl || "",
          fitfaatMembershipId: fitfaatResult?.fitfaatMembershipId ?? null,
          fitfaatMembershipHoursId: fitfaatResult?.fitfaatMembershipHoursId ?? null,
          fitfaatSeatId: fitfaatResult?.fitfaatSeatId ?? null,
          fitfaatLockerId: fitfaatResult?.fitfaatLockerId ?? null,
          fitfaatSyncStatus: fitfaatResult?.syncStatus || (userPhone ? "partial" : "pending"),
          fitfaatSyncMessage: fitfaatResult?.message || "",
        },
        { upsert: true, new: true }
      );
    }
  } catch (persistErr) {
    console.warn("[Admin Approval] MongoDB Booking persist error:", persistErr);
  }

  const qrGeneratedAt = new Date();

  if (userEmail && userEmail.includes("@")) {
    sendBookingConfirmationEmail({
      to: userEmail,
      name: userName,
      bookingRef,
      seatLabel,
      roomName: "Main Study Sanctuary",
      timeSlotOrDuration: planId || "Workstation Session",
      startDate,
      endDate,
      hours,
      startHour,
      dailySlot,
      qrGeneratedAt,
      amountRupees,
      doorPin,
      qrPassToken,
      qrImageUrlOverride: fitfaatResult?.fitfaatQrCodeUrl || undefined,
    }).catch((e) => console.warn("[Admin Approval Email] Error:", e));
  }

  if (userPhone) {
    sendWhatsAppBookingPass({
      phone: userPhone,
      name: userName,
      passCode: doorPin,
      qrPassToken,
      qrImageUrlOverride: fitfaatResult?.fitfaatQrCodeUrl || undefined,
      seatOrPass: seatLabel,
      slotOrDates: `${startDate} to ${endDate}`,
      startDate,
      endDate,
      hours,
      startHour,
      dailySlot,
      qrGeneratedAt,
      amountRupees,
    }).catch((e) => console.warn("[Admin Approval WhatsApp] Error:", e));
  }

  return {
    fitfaatSyncStatus: fitfaatResult?.syncStatus || (userPhone ? "partial" : "pending"),
    fitfaatSyncMessage: fitfaatResult?.message || "",
    fitfaatUserId: fitfaatResult?.fitfaatUserId || existingFitFaatUserId || undefined,
  };
}

/**
 * Mark a rejected booking as cancelled in MongoDB so it stays out of pending queue after restarts.
 */
export async function markMongoBookingCancelled(requestId: string): Promise<void> {
  try {
    if (await isMongoAvailable()) {
      await Booking.findOneAndUpdate({ bookingRef: requestId }, { status: "cancelled" });
    }
  } catch (err) {
    console.warn("[Admin Reject] MongoDB Booking update error:", err);
  }
}
