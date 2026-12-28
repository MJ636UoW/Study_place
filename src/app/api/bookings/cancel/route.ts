import { NextRequest, NextResponse } from "next/server";
import { createChangeRequest } from "@/lib/booking/changeRequests";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { bookingId, reason, userId } = body;

    if (!bookingId) {
      return NextResponse.json({ error: "Missing bookingId." }, { status: 400 });
    }

    const cookieEmail = req.cookies.get("esz_student_email")?.value;
    const email = body.userEmail || userId || (cookieEmail ? decodeURIComponent(cookieEmail) : undefined);

    // Non-negotiable rule: Customers CANNOT directly cancel confirmed bookings.
    // All cancellations create a PENDING request for admin approval.
    const result = await createChangeRequest({
      bookingRef: String(bookingId),
      userEmail: typeof email === "string" && email.includes("@") ? email : undefined,
      type: "CANCELLATION",
      reason: reason || "Member requested cancellation via Dashboard.",
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error || "Unable to submit cancellation request." }, { status: 400 });
    }

    return NextResponse.json({
      success: true,
      status: "PENDING",
      request: result.request,
      message:
        "Cancellation request submitted for admin approval. Your booking remains active until approved by an administrator.",
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
