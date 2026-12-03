import { NextRequest, NextResponse } from "next/server";
import { getFitFaatLibraryCatalog } from "@/lib/fitfaat";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const force = req.nextUrl.searchParams.get("refresh") === "1";
    const catalog = await getFitFaatLibraryCatalog(force);
    return NextResponse.json(catalog, { status: 200 });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to fetch FitFaat catalog";
    return NextResponse.json(
      { success: false, memberships: [], lockers: [], seats: [], error: msg },
      { status: 500 }
    );
  }
}
