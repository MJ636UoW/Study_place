import { NextRequest, NextResponse } from "next/server";
import { createChangeRequest, listChangeRequests } from "@/lib/booking/changeRequests";
import { sendEmail } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const cookieEmail = req.cookies.get("esz_student_email")?.value;
  const email = (
    req.nextUrl.searchParams.get("email") ||
    (cookieEmail ? decodeURIComponent(cookieEmail) : "")
  ).trim();

  if (!email) {
    return NextResponse.json({ success: true, requests: [] });
  }
  const requests = await listChangeRequests(email);
  return NextResponse.json({ success: true, requests });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { bookingRef, type, reason, proposedSchedule, additionalHours, additionalAmountPaise } = body;
    const cookieEmail = req.cookies.get("esz_student_email")?.value;
    const userEmail = body.userEmail || (cookieEmail ? decodeURIComponent(cookieEmail) : undefined);

    if (!bookingRef || !type || !["SLOT_CHANGE", "EXTENSION", "CANCELLATION"].includes(type)) {
      return NextResponse.json(
        { success: false, error: "bookingRef and valid type (SLOT_CHANGE | EXTENSION | CANCELLATION) are required." },
        { status: 400 }
      );
    }

    const res = await createChangeRequest({
      bookingRef: String(bookingRef),
      userEmail,
      type,
      reason,
      proposedSchedule,
      additionalHours,
      additionalAmountPaise,
    });

    if (!res.success || !res.request) {
      return NextResponse.json({ success: false, error: res.error || "Failed to submit request." }, { status: 400 });
    }

    if (res.request.userEmail?.includes("@")) {
      sendEmail({
        to: res.request.userEmail,
        subject: `Request Received (${type.replace("_", " ")}) — ${res.request.bookingRef} | Elite Study Zone`,
        html: `<p>Hi ${res.request.userName},</p><p>Your <strong>${type.replace("_", " ")}</strong> request (<strong>${res.request.requestId}</strong>) for booking <strong>${res.request.bookingRef}</strong> has been received and is <strong>PENDING admin approval</strong>.</p><p>Your existing confirmed booking schedule remains unchanged until reviewed.</p>`,
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      request: res.request,
      message: `${type.replace("_", " ")} request submitted for admin approval. Your current booking stays unchanged until approved.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Request failed";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
