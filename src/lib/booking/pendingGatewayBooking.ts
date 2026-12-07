import { isMongoAvailable, findUserByEmail } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import { getIstDateAndHour } from "@/lib/dateUtils";

export interface GatewayBookingInput {
  bookingRef: string;
  amountPaise: number;
  seatId?: string;
  seatLabel?: string;
  lockerLabel?: string;
  tierName?: string;
  hours?: number;
  startHour?: number | null;
  dailySlot?: string;
  startDate?: string;
  endDate?: string;
  name?: string;
  email?: string;
  phone?: string;
  cookieEmail?: string;
}

/**
 * Persists a pending MongoDB Booking before redirecting the user to an external payment gateway
 * (PhonePe PG, Stripe Checkout, etc.) so callback verification can immediately issue the QR pass.
 */
export async function upsertPendingGatewayBooking(input: GatewayBookingInput): Promise<{
  cleanRef: string;
  resolvedEmail: string;
  resolvedName: string;
}> {
  const resolvedEmail = (
    input.email || (input.cookieEmail ? decodeURIComponent(input.cookieEmail) : "")
  )
    .trim()
    .toLowerCase();
  const resolvedName = (input.name || "Scholar").trim();
  const { todayStr } = getIstDateAndHour();
  const cleanRef = String(input.bookingRef).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 34);

  if (await isMongoAvailable()) {
    const dbUser: any = resolvedEmail ? await findUserByEmail(resolvedEmail) : null;
    await Booking.findOneAndUpdate(
      { bookingRef: cleanRef },
      {
        bookingRef: cleanRef,
        userId: dbUser?._id || resolvedEmail || "student",
        userName: resolvedName,
        userEmail: resolvedEmail || "student@elitestudyzone.in",
        userPhone: input.phone || "",
        seatId: input.seatId || "desk-04",
        seatLabel: input.seatLabel || "Dedicated Workstation",
        lockerLabel: input.lockerLabel || "None",
        tierName: input.tierName || "Workstation Session",
        hours: Number(input.hours || 2),
        startHour:
          input.startHour !== undefined && input.startHour !== null
            ? Number(input.startHour)
            : null,
        dailySlot: input.dailySlot || "",
        startDate: new Date(input.startDate || todayStr),
        endDate: new Date(input.endDate || input.startDate || todayStr),
        status: "pending",
        amountPaise: Math.round(Number(input.amountPaise)),
        fitfaatSyncStatus: "pending",
      },
      { upsert: true, new: true }
    );
  }

  return { cleanRef, resolvedEmail, resolvedName };
}
