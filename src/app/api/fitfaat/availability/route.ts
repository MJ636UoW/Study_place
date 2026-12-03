import { NextRequest, NextResponse } from "next/server";
import { checkFitFaatSlotAvailability } from "@/lib/fitfaat";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { planText, hours, seatId, lockerId, startDate, startHour, dailySlot } = body;

    const result = await checkFitFaatSlotAvailability({
      planText,
      hours: hours ? Number(hours) : undefined,
      seatId,
      lockerId,
      startDate,
      startHour: startHour !== undefined ? Number(startHour) : null,
      dailySlot,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "FitFaat availability check failed";
    return NextResponse.json({ apiSuccess: false, error: msg }, { status: 500 });
  }
}
