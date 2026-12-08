import { type NextRequest, NextResponse } from "next/server";
import { AdminService } from "@/lib/admin/adminService";
import { BookingEngine } from "@/lib/booking/bookingEngine";
import { dispatchApprovalSideEffects, markMongoBookingCancelled } from "@/lib/booking/serverApprovalDispatch";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";

function isAuthorizedAdmin(request: NextRequest): boolean {
  if (AdminService.verifyAdminAuth(request.headers)) return true;
  return request.cookies.get("esz_admin_session")?.value === "active_token_9842";
}

async function hydratePendingFromMongo(): Promise<void> {
  try {
    if (await isMongoAvailable()) {
      const dbPending = await Booking.find({ status: "pending" }).sort({ createdAt: -1 }).lean();
      const existingReqs = BookingEngine.getAllRequests();
      for (const b of dbPending) {
        const memExisting = existingReqs.find(
          (r) => r.id === b.bookingRef || r.requestNumber === b.bookingRef
        );
        if (
          memExisting &&
          (memExisting.status === "approved" ||
            memExisting.status === "rejected" ||
            memExisting.status === "expired")
        ) {
          continue;
        }
        BookingEngine.addPendingUtrBooking({
          id: b.bookingRef,
          requestNumber: b.bookingRef,
          userId: b.userEmail,
          userName: b.userName,
          userEmail: b.userEmail,
          userPhone: b.userPhone || "",
          seatId: b.seatId,
          seatLabel: b.seatLabel || b.seatId,
          lockerLabel: b.lockerLabel || "None",
          planId: b.tierName,
          hours: b.hours || 2,
          startHour: b.startHour ?? undefined,
          dailySlot: b.dailySlot || "",
          startDate: new Date(b.startDate).toISOString().split("T")[0],
          endDate: new Date(b.endDate).toISOString().split("T")[0],
          totalPricePaise: b.amountPaise || 9900,
          utrNumber: b.utrNumber || "",
        });
      }
    }
  } catch (err) {
    console.warn("[Admin Requests Hydrate] Error:", err);
  }
}

export async function GET(request: NextRequest) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json(
      { success: false, error: "UNAUTHORIZED", message: "Curatorial administrative authentication required." },
      { status: 401 }
    );
  }

  // Hydrate pending MongoDB bookings into BookingEngine so they survive server restarts
  await hydratePendingFromMongo();

  const pendingRequests = AdminService.getPendingRequests();
  const expiringHolds = AdminService.getExpiringHolds();
  const exceptions = AdminService.getPaymentExceptions();

  return NextResponse.json({
    success: true,
    pendingRequests,
    expiringHolds,
    exceptions,
  });
}

export async function POST(request: NextRequest) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json(
      { success: false, error: "UNAUTHORIZED", message: "Curatorial administrative authentication required." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const { action, requestId, holdDurationMinutes, reason, staffId = "staff_curator_1" } = body;

    if (!requestId) {
      return NextResponse.json(
        { success: false, error: "VALIDATION_ERROR", message: "requestId is required." },
        { status: 400 }
      );
    }

    await hydratePendingFromMongo();

    if (action === "approve") {
      const result = await AdminService.approveRequest(requestId, staffId, holdDurationMinutes || 15);
      if (!result.success && result.error === "INVALID_STATUS" && result.message.includes("current: approved")) {
        return NextResponse.json(
          {
            success: true,
            alreadyApproved: true,
            message: "Payment was already verified & approved! Refreshing queue.",
          },
          { status: 200 }
        );
      }
      let fitfaatInfo = "";
      if (result.success && result.approvedPayload) {
        const ff = await dispatchApprovalSideEffects(result.approvedPayload);
        if (ff.fitfaatSyncMessage) {
          fitfaatInfo = ` [FitFaat ${ff.fitfaatSyncStatus}: ${ff.fitfaatSyncMessage}]`;
        }
      }
      const { approvedPayload: _ignored, ...clientSafeResult } = result;
      return NextResponse.json(
        {
          ...clientSafeResult,
          message: `${clientSafeResult.message}${fitfaatInfo}`,
        },
        { status: result.success ? 200 : 400 }
      );
    } else if (action === "reject") {
      const result = await AdminService.rejectRequest(requestId, staffId, reason || "Curatorial desk decision");
      if (result.success) {
        await markMongoBookingCancelled(requestId);
      }
      return NextResponse.json(result, { status: result.success ? 200 : 400 });
    }

    return NextResponse.json(
      { success: false, error: "INVALID_ACTION", message: "Action must be 'approve' or 'reject'." },
      { status: 400 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Request processing failed";
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR", message }, { status: 500 });
  }
}
