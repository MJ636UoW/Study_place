import { NextRequest, NextResponse } from "next/server";
import { getCurrentUserFromRequest } from "@/lib/auth";
import { AdminService } from "@/lib/admin/adminService";
import {
  startStudySession,
  endStudySession,
  getStudentSessionSummary,
  getAllSessionsForAdmin,
} from "@/lib/sessions/studySessionService";

export const dynamic = "force-dynamic";

function isAuthorizedAdmin(req: NextRequest): boolean {
  if (AdminService.verifyAdminAuth(req.headers)) return true;
  return req.cookies.get("esz_admin_session")?.value === "active_token_9842";
}

export async function GET(req: NextRequest) {
  try {
    const isAdminQuery =
      req.nextUrl.searchParams.get("admin") === "1" ||
      req.nextUrl.searchParams.get("all") === "1";

    if (isAdminQuery) {
      if (!isAuthorizedAdmin(req)) {
        return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
      }
      const sessions = await getAllSessionsForAdmin(150);
      return NextResponse.json({
        success: true,
        sessions,
        activeCount: sessions.filter((s) => s.status === "active").length,
      });
    }

    const sessionUser = getCurrentUserFromRequest(req);
    const cookieEmail = req.cookies.get("esz_student_email")?.value
      ? decodeURIComponent(req.cookies.get("esz_student_email")!.value)
      : "";
    const queryEmail = (req.nextUrl.searchParams.get("userId") || "").trim();
    const userEmail = (queryEmail || sessionUser?.email || cookieEmail || "").trim().toLowerCase();

    if (!userEmail || !userEmail.includes("@")) {
      return NextResponse.json({
        success: true,
        userEmail: "",
        activeSession: null,
        sessions: [],
        totalAllottedMinutes: 0,
        totalUsedMinutes: 0,
        totalUsedSeconds: 0,
        remainingMinutes: 0,
        remainingSeconds: 0,
      });
    }

    const summary = await getStudentSessionSummary(userEmail);
    return NextResponse.json({ success: true, ...summary });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load study sessions";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body.action === "end" ? "end" : "start";

    const sessionUser = getCurrentUserFromRequest(req);
    const cookieEmail = req.cookies.get("esz_student_email")?.value
      ? decodeURIComponent(req.cookies.get("esz_student_email")!.value)
      : "";
    const userEmail = (body.userEmail || sessionUser?.email || cookieEmail || "").trim().toLowerCase();

    if (!userEmail || !userEmail.includes("@")) {
      return NextResponse.json({ success: false, message: "Valid student email required." }, { status: 400 });
    }

    if (action === "end") {
      await endStudySession({ userEmail });
    } else {
      await startStudySession({
        userEmail,
        userName: body.userName || sessionUser?.name || "Scholar",
        bookingRef: body.bookingRef || "",
        seatId: body.seatId || "",
        seatLabel: body.seatLabel || "",
        source: body.source || "dashboard_open",
      });
    }

    const summary = await getStudentSessionSummary(userEmail);
    return NextResponse.json({ success: true, ...summary });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to update study session";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
