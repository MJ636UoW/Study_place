import { NextRequest, NextResponse } from "next/server";
import { initiatePhonePePayPage } from "@/lib/payments/phonepe";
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

    const init = await initiatePhonePePayPage({
      merchantTransactionId: cleanRef,
      merchantUserId: resolvedEmail || "ESZUSER",
      amountPaise: Math.round(Number(amountPaise)),
      mobileNumber: phone,
      redirectUrl: `${origin}/api/payments/phonepe/callback?txnId=${encodeURIComponent(cleanRef)}`,
      callbackUrl: `${origin}/api/payments/phonepe/callback?txnId=${encodeURIComponent(cleanRef)}`,
    });

    if (!init.success || !init.redirectUrl) {
      return NextResponse.json(
        { success: false, message: init.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      redirectUrl: init.redirectUrl,
      transactionId: cleanRef,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "PhonePe initiation failed";
    return NextResponse.json({ success: false, message: msg }, { status: 500 });
  }
}
