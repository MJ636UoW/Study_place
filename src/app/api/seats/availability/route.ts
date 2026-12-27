import { NextRequest, NextResponse } from "next/server";
import { getLiveSeatsAvailability } from "@/lib/booking/seatAvailabilityServer";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const startDate = (sp.get("startDate") || "").trim();
    const endDate = (sp.get("endDate") || startDate).trim();
    const hoursRaw = sp.get("hours");
    const startHourRaw = sp.get("startHour");
    const dailySlot = sp.get("dailySlot") || "";
    const splitSessionsRaw = sp.get("splitSessions");
    let splitSessions = undefined;
    if (splitSessionsRaw) {
      try {
        const parsed = JSON.parse(splitSessionsRaw);
        if (Array.isArray(parsed) && parsed.length > 0) splitSessions = parsed;
      } catch {}
    }

    if (!startDate) {
      return NextResponse.json(
        { success: false, error: "startDate query parameter is required." },
        { status: 400 }
      );
    }

    const availabilities = await getLiveSeatsAvailability({
      startDate,
      endDate,
      hours: hoursRaw ? Number(hoursRaw) : undefined,
      startHour: startHourRaw !== null && startHourRaw !== "" ? Number(startHourRaw) : null,
      dailySlot,
      splitSessions,
    });

    return NextResponse.json({ success: true, availabilities });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load seat availability";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
