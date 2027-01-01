import { NextRequest, NextResponse } from "next/server";
import { findPassOrUserByCode } from "@/lib/hybridDb";
import { signJwtToken, setAuthCookie } from "@/lib/auth";
import { startStudySession } from "@/lib/sessions/studySessionService";
import { TEST_101_PASS, isTest101Active, matchesTest101Qr } from "@/lib/testPass101";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { code } = body;

    if (!code || typeof code !== "string" || !code.trim()) {
      return NextResponse.json({ error: "Access Code or Door PIN is required." }, { status: 400 });
    }

    const cleanCode = code.trim().toUpperCase();
    let result: any = null;

    if (matchesTest101Qr(cleanCode) && (await isTest101Active())) {
      result = {
        name: TEST_101_PASS.name,
        email: TEST_101_PASS.email,
        pin: TEST_101_PASS.accessCode,
        deskNumber: TEST_101_PASS.seatLabel,
      };
    }

    if (!result) {
      result = await findPassOrUserByCode(cleanCode);
    }

    // Also accept FitFaat numeric-then-alpha QR codes (e.g. 664613Lib, QR_664613Lib_v2.png, GU664613)
    const strippedMatch = cleanCode.match(/^(?:QR_)?(?:GU)?(\d+)(?:LIB)?(?:_V\d+)?(?:\.PNG)?$/i);
    const strippedNumeric = strippedMatch ? strippedMatch[1] : "";
    if (!result && strippedNumeric && strippedNumeric !== cleanCode) {
      result = await findPassOrUserByCode(strippedNumeric);
    }

    if (!result) {
      try {
        const { BookingEngine } = await import("@/lib/booking/bookingEngine");
        const variants = strippedNumeric
          ? [cleanCode, strippedNumeric, `${strippedNumeric}LIB`, `GU${strippedNumeric}`]
          : [cleanCode];

        const reqMatch = BookingEngine.getAllRequests().find((r: any) => {
          if (r.status !== "approved" && r.status !== "confirmed") return false;
          const essl = String(r.fitfaatCodeEssl || "").trim().toUpperCase();
          const pin = String(r.doorPin || "").trim().toUpperCase();
          return variants.includes(essl) || variants.includes(pin);
        }) as any;

        if (reqMatch) {
          result = {
            name: reqMatch.userName || "Scholar",
            email: reqMatch.userEmail || reqMatch.userId,
            pin: reqMatch.doorPin || reqMatch.fitfaatCodeEssl || cleanCode,
            deskNumber: reqMatch.seatLabel || reqMatch.seatId,
          };
        } else {
          const alloc = BookingEngine.getAllAllocations().find(
            (a) => a.passCode?.toUpperCase() === cleanCode || a.passCode?.replace(/^PASS-/, "").toUpperCase() === cleanCode
          );
          if (alloc) {
            result = {
              name: alloc.userId,
              email: `${alloc.userId}@elitestudyzone.in`,
              pin: alloc.passCode,
              deskNumber: alloc.seatId,
            };
          }
        }
      } catch (_) {}
    }

    if (!result) {
      return NextResponse.json(
        {
          error: "Invalid or expired Access Code. Please verify your PIN from your WhatsApp/Email or book an hourly pass.",
        },
        { status: 401 }
      );
    }

    const token = signJwtToken({
      userId: "code_" + (result.pin || cleanCode),
      email: result.email,
      name: result.name,
      role: "student",
    });

    await startStudySession({
      userEmail: result.email,
      userName: result.name || "Scholar",
      seatLabel: result.deskNumber || "",
      source: "portal_login",
    }).catch((err) => console.warn("[Code Login Session Start] warning:", err));

    const res = NextResponse.json({
      success: true,
      message: `Access verified! Welcome back, ${result.name}.`,
      user: {
        name: result.name,
        email: result.email,
        pin: result.pin,
        deskNumber: result.deskNumber,
      },
    });

    setAuthCookie(res, token);
    res.cookies.set("esz_student_session", "code_pass", { path: "/", maxAge: 604800, sameSite: "lax" });
    res.cookies.set("esz_student_email", encodeURIComponent(result.email), { path: "/", maxAge: 604800, sameSite: "lax" });
    res.cookies.set("esz_student_name", encodeURIComponent(result.name), { path: "/", maxAge: 604800, sameSite: "lax" });

    return res;
  } catch (error: any) {
    console.error("Code Login Error:", error);
    return NextResponse.json(
      { error: "Server error during code verification." },
      { status: 500 }
    );
  }
}
