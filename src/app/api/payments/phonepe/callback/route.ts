import { NextRequest, NextResponse } from "next/server";
import { verifyPhonePeTransactionStatus } from "@/lib/payments/phonepe";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import { dispatchApprovalSideEffects } from "@/lib/booking/serverApprovalDispatch";

export const dynamic = "force-dynamic";

async function handlePhonePeCallback(req: NextRequest) {
  let txnId = (req.nextUrl.searchParams.get("txnId") || "").trim();

  try {
    const contentType = req.headers.get("content-type") || "";
    if (req.method === "POST") {
      if (contentType.includes("application/json")) {
        const json = await req.json().catch(() => ({}));
        if (json?.response) {
          const decoded = JSON.parse(Buffer.from(json.response, "base64").toString("utf-8"));
          txnId = decoded?.data?.merchantTransactionId || txnId;
        }
        txnId = json?.transactionId || json?.merchantTransactionId || txnId;
      } else if (contentType.includes("application/x-www-form-urlencoded")) {
        const form = await req.formData().catch(() => null);
        const respB64 = form?.get("response")?.toString();
        if (respB64) {
          const decoded = JSON.parse(Buffer.from(respB64, "base64").toString("utf-8"));
          txnId = decoded?.data?.merchantTransactionId || txnId;
        }
        txnId = form?.get("transactionId")?.toString() || txnId;
      }
    }
  } catch {
    // proceed with query param txnId
  }

  const origin = `https://${req.headers.get("x-forwarded-host") || req.headers.get("host") || "elitestudyzone.in"}`;

  if (!txnId) {
    return NextResponse.redirect(`${origin}/book?payment_error=missing_txn`);
  }

  const statusRes = await verifyPhonePeTransactionStatus(txnId);
  if (!statusRes.paid) {
    return NextResponse.redirect(`${origin}/book?payment_error=failed`);
  }

  // Confirmed paid by PhonePe API: confirm booking, generate QR, send email & WhatsApp!
  if (await isMongoAvailable()) {
    const doc = await Booking.findOne({ bookingRef: txnId });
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
        utrNumber: statusRes.transactionId || txnId,
        doorPin: doc.doorPin || String(Math.floor(100000 + Math.random() * 900000)),
      });
    }
  }

  return NextResponse.redirect(`${origin}/dashboard?tab=profile&paid=1`);
}

export async function GET(req: NextRequest) {
  return handlePhonePeCallback(req);
}

export async function POST(req: NextRequest) {
  return handlePhonePeCallback(req);
}
