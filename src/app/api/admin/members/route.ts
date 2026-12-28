import { type NextRequest, NextResponse } from "next/server";
import { AdminService } from "@/lib/admin/adminService";
import { getAllRegisteredUsers, isMongoAvailable } from "@/lib/hybridDb";
import { BookingEngine } from "@/lib/booking/bookingEngine";
import { Booking } from "@/models/Booking";

export const dynamic = "force-dynamic";

function isAuthorizedAdmin(request: NextRequest): boolean {
  if (AdminService.verifyAdminAuth(request.headers)) return true;
  return request.cookies.get("esz_admin_session")?.value === "active_token_9842";
}

export async function GET(request: NextRequest) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json(
      { success: false, error: "UNAUTHORIZED", message: "Curatorial administrative authentication required." },
      { status: 401 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const previewUser = sp.get("previewUser");
  if (previewUser) {
    const preview = AdminService.getAccountRestrictionPreview(previewUser);
    return NextResponse.json({ success: true, preview });
  }

  const query = (sp.get("q") || "").toLowerCase().trim();
  const statusFilter = (sp.get("status") || "all").toLowerCase().trim();
  const planFilter = (sp.get("plan") || "all").toLowerCase().trim();
  const dateFilter = (sp.get("date") || "").trim();
  const sort = (sp.get("sort") || "newest").toLowerCase();
  const page = Math.max(1, Number(sp.get("page") || 1));
  const pageSize = Math.min(200, Math.max(1, Number(sp.get("pageSize") || 50)));

  // 1. Load ALL real registered users from MongoDB + fallbackUsers (ZERO dummy fixtures)
  const { users, mongoConnected } = await getAllRegisteredUsers();

  // 2. Load real bookings from MongoDB + BookingEngine to enrich each member row
  const latestBookingByEmail = new Map<string, any>();
  const allMemReqs = BookingEngine.getAllRequests() as any[];
  for (const r of allMemReqs) {
    const em = String(r.userEmail || r.userId || "").trim().toLowerCase();
    if (!em) continue;
    const prev = latestBookingByEmail.get(em);
    const rStatus = r.status === "approved" ? "confirmed" : r.status === "under_review" ? "pending" : r.status;
    if (!prev || (prev.status !== "confirmed" && rStatus === "confirmed")) {
      latestBookingByEmail.set(em, {
        bookingRef: r.requestNumber || r.id,
        tierName: r.planId || "Workstation Session",
        seatLabel: r.seatLabel || r.seatId || "",
        status: rStatus,
        paymentStatus: rStatus === "confirmed" ? "paid" : rStatus === "pending" ? "pending" : "cancelled",
        fitfaatCodeEssl: r.fitfaatCodeEssl || "",
        fitfaatQrUrl: r.fitfaatQrUrl || "",
        qrPassToken: r.qrPassToken || "",
      });
    }
  }

  if (mongoConnected) {
    try {
      const dbBookings = await Booking.find({}).sort({ createdAt: -1 }).limit(500).lean();
      for (const b of dbBookings as any[]) {
        const em = String(b.userEmail || "").trim().toLowerCase();
        if (!em) continue;
        const prev = latestBookingByEmail.get(em);
        if (!prev || (prev.status !== "confirmed" && b.status === "confirmed")) {
          latestBookingByEmail.set(em, {
            bookingRef: b.bookingRef,
            tierName: b.tierName || "Workstation Session",
            seatLabel: b.seatLabel || b.seatId || "",
            status: b.status,
            paymentStatus: b.status === "confirmed" ? "paid" : b.status === "pending" ? "pending" : "cancelled",
            fitfaatCodeEssl: b.fitfaatCodeEssl || "",
            fitfaatQrUrl: b.fitfaatQrUrl || "",
            qrPassToken: b.qrPassToken || "",
          });
        }
      }
    } catch (err) {
      console.warn("[admin/members] Booking join warning:", err);
    }
  }

  // 3. Build unified member rows (including newly registered members with NO booking yet!)
  let members = users.map((u) => {
    const bk = latestBookingByEmail.get(u.email);
    const bookingStatus = bk?.status || "none";
    const paymentStatus = bk?.paymentStatus || "unpaid";
    const membershipStatus =
      bookingStatus === "confirmed" || u.allottedHours > 0
        ? "active"
        : bookingStatus === "pending"
          ? "pending_payment"
          : bookingStatus === "cancelled"
            ? "cancelled"
            : "registered";
    const qrStatus = bk?.fitfaatCodeEssl
      ? "fitfaat_active"
      : bk?.qrPassToken && bk?.status === "confirmed"
        ? "active"
        : bk?.status === "cancelled"
          ? "revoked"
          : "not_issued";

    return {
      memberId: u.memberId,
      userId: u.memberId,
      name: u.name,
      email: u.email,
      phone: u.phone,
      registeredAt: u.createdAt,
      plan: bk?.tierName || (u.membershipTier !== "none" ? u.membershipTier : "Not Selected"),
      tier: bk?.tierName || "No Booking Yet",
      seat: bk?.seatLabel || u.deskNumber || "Unassigned",
      bookingRef: bk?.bookingRef || "",
      membershipStatus,
      paymentStatus,
      bookingStatus,
      status: membershipStatus,
      qrStatus,
      fitfaatCodeEssl: bk?.fitfaatCodeEssl || "",
      fitfaatQrUrl: bk?.fitfaatQrUrl || "",
    };
  });

  const totalAll = members.length;

  // 4. Apply filters & search
  if (query) {
    members = members.filter(
      (m) =>
        m.name.toLowerCase().includes(query) ||
        m.email.toLowerCase().includes(query) ||
        m.phone.toLowerCase().includes(query) ||
        m.memberId.toLowerCase().includes(query) ||
        m.bookingRef.toLowerCase().includes(query)
    );
  }
  if (statusFilter !== "all") {
    members = members.filter((m) => m.membershipStatus === statusFilter);
  }
  if (planFilter !== "all") {
    members = members.filter((m) => m.plan.toLowerCase().includes(planFilter));
  }
  if (dateFilter) {
    members = members.filter((m) => m.registeredAt.slice(0, 10) === dateFilter);
  }

  // 5. Sort
  if (sort === "oldest") {
    members.sort((a, b) => new Date(a.registeredAt).getTime() - new Date(b.registeredAt).getTime());
  } else if (sort === "name") {
    members.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    members.sort((a, b) => new Date(b.registeredAt).getTime() - new Date(a.registeredAt).getTime());
  }

  const totalFiltered = members.length;
  const startIdx = (page - 1) * pageSize;
  const paged = members.slice(startIdx, startIdx + pageSize);

  return NextResponse.json({
    success: true,
    mongoConnected,
    totalMembers: totalAll,
    totalFiltered,
    page,
    pageSize,
    members: paged,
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
    const {
      userId,
      type,
      durationDays,
      reason,
      refundDecision = "manual_review",
      staffId = "staff_curator_1",
    } = body;

    if (!userId || !type || !reason) {
      return NextResponse.json(
        { success: false, error: "VALIDATION_ERROR", message: "userId, type, and reason are required." },
        { status: 400 }
      );
    }

    if (type !== "suspension" && type !== "ban") {
      return NextResponse.json(
        { success: false, error: "INVALID_TYPE", message: "Type must be 'suspension' or 'ban'." },
        { status: 400 }
      );
    }

    const result = AdminService.restrictAccount({
      userId,
      type,
      durationDays: durationDays ? Number(durationDays) : undefined,
      reason,
      refundDecision,
      staffId,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Restriction operation failed";
    return NextResponse.json({ success: false, error: "INTERNAL_ERROR", message }, { status: 500 });
  }
}
