import { NextRequest, NextResponse } from "next/server";
import { createStripeCheckoutSession } from "@/lib/payments/stripe";
import { upsertPendingGatewayBooking } from "@/lib/booking/pendingGatewayBooking";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      bookingRef,
      amountPaise,
      seatId,
      seatLabel,
      lockerLabel,
      tierName,
      hours,
      startHour,
      dailySlot,
      startDate,
      endDate,
      name,
      email,
      phone,
      durationLabel,
    } = body;

    if (!bookingRef || !amountPaise || Number(amountPaise) < 100) {
      return NextResponse.json(
        { success: false, message: "Valid bookingRef and amountPaise are required." },
        { status: 400 }
      );
    }

    const { cleanRef, resolvedEmail } = await upsertPendingGatewayBooking({
      bookingRef,
      amountPaise,
      seatId,
      seatLabel,
      lockerLabel,
      tierName,
      hours,
      startHour,
      dailySlot,
      startDate,
      endDate,
      name,
      email,
      phone,
      cookieEmail: req.cookies.get("esz_student_email")?.value,
    });

    const origin =
      req.headers.get("origin") ||
      `https://${req.headers.get("x-forwarded-host") || req.headers.get("host") || "elitestudyzone.in"}`;

    const sessionRes = await createStripeCheckoutSession({
      bookingRef: cleanRef,
      amountPaise: Math.round(Number(amountPaise)),
      seatLabel: seatLabel || "Dedicated Workstation",
      durationLabel: durationLabel || tierName || "Study Session",
      customerEmail: resolvedEmail || undefined,
      successUrl: `${origin}/api/payments/stripe/callback?session_id={CHECKOUT_SESSION_ID}&bookingRef=${encodeURIComponent(cleanRef)}`,
      cancelUrl: `${origin}/book?payment_error=cancelled`,
    });

    if (!sessionRes.success || !sessionRes.redirectUrl) {
      return NextResponse.json(
        { success: false, message: sessionRes.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      redirectUrl: sessionRes.redirectUrl,
      sessionId: sessionRes.sessionId,
      bookingRef: cleanRef,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Stripe initiation failed";
    return NextResponse.json({ success: false, message: msg }, { status: 500 });
  }
}
