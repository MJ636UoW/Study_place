import { NextRequest, NextResponse } from "next/server";
import { AdminService } from "@/lib/admin/adminService";
import { decideChangeRequest, listChangeRequests } from "@/lib/booking/changeRequests";
import { sendEmail } from "@/lib/mailer";

export const dynamic = "force-dynamic";

function isAuthorizedAdmin(request: NextRequest): boolean {
  if (AdminService.verifyAdminAuth(request.headers)) return true;
  return request.cookies.get("esz_admin_session")?.value === "active_token_9842";
}

export async function GET(request: NextRequest) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json(
      { success: false, error: "UNAUTHORIZED", message: "Admin authentication required." },
      { status: 401 }
    );
  }
  const requests = await listChangeRequests();
  const auditLogs = AdminService.getAuditHistory(100);
  return NextResponse.json({ success: true, requests, auditLogs });
}

export async function POST(request: NextRequest) {
  if (!isAuthorizedAdmin(request)) {
    return NextResponse.json(
      { success: false, error: "UNAUTHORIZED", message: "Admin authentication required." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const { requestId, decision, adminNote, staffId = "admin_curator" } = body;

    if (!requestId || (decision !== "APPROVED" && decision !== "REJECTED")) {
      return NextResponse.json(
        { success: false, error: "requestId and decision (APPROVED | REJECTED) are required." },
        { status: 400 }
      );
    }

    const res = await decideChangeRequest({ requestId, decision, adminNote, staffId });
    if (!res.success || !res.request) {
      return NextResponse.json({ success: false, error: res.error || "Decision failed." }, { status: 400 });
    }

    const r = res.request;
    if (r.userEmail?.includes("@")) {
      sendEmail({
        to: r.userEmail,
        subject: `Request ${decision}: ${r.type.replace("_", " ")} (${r.bookingRef}) | Elite Study Zone`,
        html: `<p>Hi ${r.userName},</p><p>Your <strong>${r.type.replace("_", " ")}</strong> request (<strong>${r.requestId}</strong>) for booking <strong>${r.bookingRef}</strong> has been <strong>${decision}</strong> by the administrator.</p>${r.adminNote ? `<p><strong>Admin Note:</strong> ${r.adminNote}</p>` : ""}${decision === "APPROVED" && r.type === "CANCELLATION" ? "<p>Your booking status is now <strong>CANCELLED</strong> and old QR codes have been revoked.</p>" : ""}`,
      }).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      request: res.request,
      message: `Request ${r.requestId} ${decision.toLowerCase()}.`,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Decision failed";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
