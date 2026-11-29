import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail } from "@/lib/hybridDb";
import { getCurrentUserFromRequest } from "@/lib/auth";

export async function GET(req: NextRequest) {
  try {
    const session = getCurrentUserFromRequest(req);
    if (!session) {
      return NextResponse.json({ authenticated: false, user: null }, { status: 200 });
    }

    let user = null;
    try {
      user = await findUserByEmail(session.email);
    } catch (_) {
      // Gracefully continue with session data if DB is temporarily connecting
    }

    const derivedName = user?.name || session.name || (session.email ? session.email.split("@")[0] : "Scholar");

    // Door PIN is strictly accessible ONLY if student has an active paid booking or allotted hours
    let hasApprovedBooking = Boolean(user && user.allottedHours && user.allottedHours > 0);
    let activePin: string | null = null;

    if (!hasApprovedBooking) {
      try {
        const { BookingEngine } = await import("@/lib/booking/bookingEngine");
        const alloc = BookingEngine.getAllAllocations().find(
          (a) => a.userId === session.email && (a.status === "active" || a.status === "walk_in")
        );
        if (alloc && alloc.passCode && !alloc.passCode.includes("Pending")) {
          hasApprovedBooking = true;
          activePin = alloc.passCode;
        }
      } catch (_) {}
    }

    if (hasApprovedBooking) {
      activePin = activePin || user?.biometricPin || req.cookies.get("esz_student_pin")?.value || null;
    }

    return NextResponse.json({
      authenticated: true,
      user: {
        name: derivedName,
        email: session.email,
        phone: user?.phone || "",
        role: user?.role || session.role || "student",
        allottedHours: user?.allottedHours || 0,
        usedHours: user?.usedHours || 0,
        deskNumber: user?.deskNumber || "",
        lockerNumber: user?.lockerNumber || "",
        biometricPin: activePin,
        doorPin: activePin,
        emailVerified: user?.emailVerified ?? true,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ authenticated: false, error: error.message }, { status: 200 });
  }
}
