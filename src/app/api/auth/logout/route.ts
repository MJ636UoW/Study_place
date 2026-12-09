import { NextRequest, NextResponse } from "next/server";
import { clearAuthCookie, getCurrentUserFromRequest } from "@/lib/auth";
import { endStudySession } from "@/lib/sessions/studySessionService";

export async function POST(req: NextRequest) {
  let endedSession = null;
  try {
    const session = getCurrentUserFromRequest(req);
    const cookieEmail = req.cookies.get("esz_student_email")?.value
      ? decodeURIComponent(req.cookies.get("esz_student_email")!.value)
      : "";
    const email = (session?.email || cookieEmail || "").trim().toLowerCase();
    if (email && email.includes("@")) {
      endedSession = await endStudySession({ userEmail: email });
    }
  } catch (err) {
    console.warn("[Logout Session End] warning:", err);
  }

  const res = NextResponse.json({
    success: true,
    message: "Signed out successfully",
    endedSession,
  });
  clearAuthCookie(res);
  res.cookies.set("esz_student_session", "", { path: "/", maxAge: 0 });
  res.cookies.set("esz_student_email", "", { path: "/", maxAge: 0 });
  res.cookies.set("esz_student_name", "", { path: "/", maxAge: 0 });
  res.cookies.set("esz_admin_session", "", { path: "/", maxAge: 0 });
  return res;
}
