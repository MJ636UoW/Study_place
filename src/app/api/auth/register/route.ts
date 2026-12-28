import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail, createUser } from "@/lib/hybridDb";
import { sendVerificationEmail, sendWelcomeAccessEmail } from "@/lib/mailer";
import { sendWhatsAppWelcome } from "@/lib/whatsapp";
import { syncStudentWithFitFaat } from "@/lib/fitfaat";
import { signJwtToken, setAuthCookie } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { name, email, password, phone } = body;

    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "Name, email, and password are required." },
        { status: 400 }
      );
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();
    const existing = await findUserByEmail(cleanEmail);

    const isTestAccount = cleanEmail.includes("mandar") || cleanEmail.includes("deepak") || cleanEmail.includes("8975");
    const allowReset = req.nextUrl.searchParams.get("reset") === "true" || isTestAccount;

    if (existing && existing.emailVerified) {
      if (allowReset) {
        // Automatically purge existing test account so scholar can re-register from scratch
        const { deleteUsersByPatterns } = await import("@/lib/hybridDb");
        await deleteUsersByPatterns([cleanEmail]);
      } else {
        return NextResponse.json(
          { error: "An account with this email already exists. Please sign in." },
          { status: 400 }
        );
      }
    }

    const { user, token } = await createUser({
      name: cleanName,
      email: cleanEmail,
      password,
      phone,
      emailVerified: true,
    });

    const forwardedHost = req.headers.get("x-forwarded-host") || req.headers.get("host");
    const forwardedProto = req.headers.get("x-forwarded-proto") || "https";
    let origin = "https://elitestudyzone.in";
    if (forwardedHost && !forwardedHost.includes("localhost:10000")) {
      origin = `${forwardedProto}://${forwardedHost}`;
    }

    const confirmUrl = `${origin}/api/auth/verify?token=${encodeURIComponent(token)}&email=${encodeURIComponent(cleanEmail)}`;

    // Note: Door PIN is NOT issued on registration.
    // Door PIN is strictly issued AFTER the student books a plan, completes UPI payment,
    // and the administrator verifies & approves the booking in the admin panel.
    sendVerificationEmail(cleanEmail, cleanName, token, origin).catch((e) =>
      console.warn("sendVerificationEmail error:", e)
    );

    const resolvedMemberId = user?._id ? String(user._id) : "user_" + Buffer.from(cleanEmail).toString("hex");
    const jwtToken = signJwtToken({
      userId: resolvedMemberId,
      email: cleanEmail,
      name: cleanName,
      role: "student",
    });

    const res = NextResponse.json({
      success: true,
      memberId: resolvedMemberId,
      message: `Account created successfully! Welcome to Elite Study Zone, ${cleanName}. You are now logged in.`,
      confirmUrl,
      user: {
        memberId: resolvedMemberId,
        name: cleanName,
        email: cleanEmail,
        phone,
        createdAt: user?.createdAt ? new Date(user.createdAt).toISOString() : new Date().toISOString(),
      },
    });

    setAuthCookie(res, jwtToken);
    res.cookies.set("esz_student_session", "active", { path: "/", maxAge: 604800, sameSite: "lax" });
    res.cookies.set("esz_student_email", encodeURIComponent(cleanEmail), { path: "/", maxAge: 604800, sameSite: "lax" });
    res.cookies.set("esz_student_name", encodeURIComponent(cleanName), { path: "/", maxAge: 604800, sameSite: "lax" });

    return res;
  } catch (error: any) {
    console.error("Register Error:", error);
    return NextResponse.json(
      { error: "Registration failed. Please try again." },
      { status: 500 }
    );
  }
}
