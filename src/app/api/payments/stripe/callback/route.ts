import { NextRequest, NextResponse } from "next/server";
import { retrieveStripeCheckoutSession } from "@/lib/payments/stripe";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import { dispatchApprovalSideEffects } from "@/lib/booking/serverApprovalDispatch";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sessionId = (req.nextUrl.searchParams.get("session_id") || "").trim();
  const queryRef = (req.nextUrl.searchParams.get("bookingRef") || "").trim();
  const origin = `https://${req.headers.get("x-forwarded-host") || req.headers.get("host") || "elitestudyzone.in"}`;

  if (!sessionId) {
    return NextResponse.redirect(`${origin}/book?payment_error=missing_session`);
  }

  const verifyRes = await retrieveStripeCheckoutSession(sessionId);
  const bookingRef = verifyRes.bookingRef || queryRef;

  if (!verifyRes.paid || !bookingRef) {
    return NextResponse.redirect(`${origin}/book?payment_error=failed`);
  }

  if (await isMongoAvailable()) {
    const doc = await Booking.findOne({ bookingRef });
    if (doc) {
      const startStr = new Date(doc.startDate).toISOString().split("T")[0];
      const endStr = new Date(doc.endDate).toISOString().split("T")[0];
      await dispatchApprovalSideEffects({
        bookingRef: doc.bookingRef,
        userId: String(doc.userId || doc.userEmail),
        userEmail: doc.userEmail,
        userName: doc.userName,
        userPhone: doc.userPhone || "",
        seatId: doc.seatId,
        seatLabel: doc.seatLabel || doc.seatId,
        lockerLabel: doc.lockerLabel || "None",
        planId: doc.tierName,
        hours: doc.hours || 2,
        startHour: doc.startHour ?? undefined,
        dailySlot: doc.dailySlot || "",
        startDate: startStr,
        endDate: endStr,
        totalPricePaise: doc.amountPaise || 9900,
        utrNumber: verifyRes.paymentIntentId || sessionId,
        doorPin: doc.doorPin || String(Math.floor(100000 + Math.random() * 900000)),
      });
    }
  }

  return NextResponse.redirect(`${origin}/dashboard?tab=profile&paid=1`);
}
