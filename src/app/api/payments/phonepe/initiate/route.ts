import { NextRequest, NextResponse } from "next/server";
import { initiatePhonePePayPage } from "@/lib/payments/phonepe";
import { isMongoAvailable, findUserByEmail } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import { getIstDateAndHour } from "@/lib/dateUtils";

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

    const cookieEmail = req.cookies.get("esz_student_email")?.value;
    const resolvedEmail = (email || (cookieEmail ? decodeURIComponent(cookieEmail) : "")).trim().toLowerCase();
    const resolvedName = (name || "Scholar").trim();
    const { todayStr } = getIstDateAndHour();
    const cleanRef = String(bookingRef).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 34);

    if (await isMongoAvailable()) {
      const dbUser: any = resolvedEmail ? await findUserByEmail(resolvedEmail) : null;
      await Booking.findOneAndUpdate(
        { bookingRef: cleanRef },
        {
          bookingRef: cleanRef,
          userId: dbUser?._id || resolvedEmail || "student",
          userName: resolvedName,
          userEmail: resolvedEmail || "student@elitestudyzone.in",
          userPhone: phone || "",
          seatId: seatId || "desk-04",
          seatLabel: seatLabel || "Dedicated Workstation",
          lockerLabel: lockerLabel || "None",
          tierName: tierName || "Workstation Session",
          hours: Number(hours || 2),
          startHour: startHour !== undefined && startHour !== null ? Number(startHour) : null,
          dailySlot: dailySlot || "",
          startDate: new Date(startDate || todayStr),
          endDate: new Date(endDate || startDate || todayStr),
          status: "pending",
          amountPaise: Math.round(Number(amountPaise)),
          fitfaatSyncStatus: "pending",
        },
        { upsert: true, new: true }
      );
    }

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
