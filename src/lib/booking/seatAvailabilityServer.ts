import { SEATS_FIXTURE_18, type SeatAvailability, type SeatStatus } from "@/lib/bookingAdapter";
import { doDateAndTimeSlotsOverlap, normalizeSeatId, describeQrPassValidity } from "@/lib/dateUtils";
import type { SplitSession } from "@/lib/booking/splitSessions";
import { isMongoAvailable } from "@/lib/hybridDb";
import { Booking } from "@/models/Booking";
import { BookingEngine } from "./bookingEngine";

export interface LiveAvailabilityQuery {
  startDate: string;
  endDate?: string;
  hours?: number;
  startHour?: number | null;
  dailySlot?: string;
  splitSessions?: SplitSession[];
  excludeBookingRef?: string;
}

interface ConflictRecord {
  status: SeatStatus;
  reason: string;
}

function setConflict(map: Map<string, ConflictRecord>, seatId: string, next: ConflictRecord) {
  const existing = map.get(seatId);
  // "unavailable" (confirmed/approved) always takes precedence over "temporarily_held"
  if (!existing || (existing.status !== "unavailable" && next.status === "unavailable")) {
    map.set(seatId, next);
  }
}

/**
 * Computes real-time seat availability across all 18 workstations by checking both
 * persistent MongoDB bookings and active BookingEngine holds/requests against the requested
 * calendar date range AND daily study time slot (IST).
 */
export async function getLiveSeatsAvailability(
  query: LiveAvailabilityQuery
): Promise<SeatAvailability[]> {
  BookingEngine.releaseExpiredHolds();

  const reqStart = (query.startDate || "").slice(0, 10);
  const reqEnd = (query.endDate || query.startDate || "").slice(0, 10);
  const reqSlot = {
    startDate: reqStart,
    endDate: reqEnd,
    hours: query.hours,
    startHour: query.startHour,
    dailySlot: query.dailySlot,
    splitSessions: query.splitSessions,
  };

  const conflicts = new Map<string, ConflictRecord>();

  // 1. Check MongoDB Booking records (confirmed + pending)
  try {
    if (reqStart && (await isMongoAvailable())) {
      const startBound = new Date(`${reqStart}T00:00:00.000Z`);
      const endBound = new Date(`${reqEnd}T23:59:59.999Z`);
      // Subtract 1 day buffer for timezone edge safety before filtering accurately with doDateAndTimeSlotsOverlap
      startBound.setUTCDate(startBound.getUTCDate() - 1);
      endBound.setUTCDate(endBound.getUTCDate() + 1);

      const docs = await Booking.find({
        status: { $in: ["confirmed", "pending"] },
        startDate: { $lte: endBound },
        endDate: { $gte: startBound },
      })
        .select("bookingRef seatId startDate endDate hours startHour dailySlot splitSessions status")
        .lean();

      for (const doc of docs) {
        if (query.excludeBookingRef && doc.bookingRef === query.excludeBookingRef) continue;
        const bStart = new Date(doc.startDate).toISOString().slice(0, 10);
        const bEnd = new Date(doc.endDate).toISOString().slice(0, 10);
        const overlaps = doDateAndTimeSlotsOverlap(reqSlot, {
          startDate: bStart,
          endDate: bEnd,
          hours: doc.hours,
          startHour: doc.startHour,
          dailySlot: doc.dailySlot,
          splitSessions: doc.splitSessions,
        });
        if (!overlaps) continue;

        const normSeat = normalizeSeatId(doc.seatId || "");
        const validity = describeQrPassValidity({
          startDate: bStart,
          endDate: bEnd,
          hours: doc.hours,
          startHour: doc.startHour,
          dailySlot: doc.dailySlot,
        });

        if (doc.status === "confirmed") {
          setConflict(conflicts, normSeat, {
            status: "unavailable",
            reason: `Booked & Frozen for this slot (${validity.slotHoursLabel})`,
          });
        } else {
          setConflict(conflicts, normSeat, {
            status: "temporarily_held",
            reason: `Hold / Pending Admin Approval (${validity.slotHoursLabel})`,
          });
        }
      }
    }
  } catch (err) {
    console.warn("[SeatAvailabilityServer] MongoDB lookup warning:", err);
  }

  // 2. Check active BookingEngine requests & allocations (in-memory holds / approvals)
  if (reqStart) {
    for (const r of BookingEngine.getAllRequests() as any[]) {
      if (query.excludeBookingRef && (r.requestNumber === query.excludeBookingRef || r.id === query.excludeBookingRef)) {
        continue;
      }
      if (!r.seatId || String(r.seatId).startsWith("seat-N")) continue;
      if (r.status !== "approved" && r.status !== "under_review") continue;
      const overlaps = doDateAndTimeSlotsOverlap(reqSlot, {
        startDate: r.startDate,
        endDate: r.endDate,
        hours: r.hours,
        startHour: r.startHour,
        dailySlot: r.dailySlot,
        splitSessions: r.splitSessions,
      });
      if (!overlaps) continue;

      const normSeat = normalizeSeatId(r.seatId || "");
      const validity = describeQrPassValidity({
        startDate: r.startDate,
        endDate: r.endDate,
        hours: r.hours,
        startHour: r.startHour,
        dailySlot: r.dailySlot,
      });

      setConflict(conflicts, normSeat, {
        status: r.status === "approved" ? "unavailable" : "temporarily_held",
        reason:
          r.status === "approved"
            ? `Booked & Frozen for this slot (${validity.slotHoursLabel})`
            : `Hold / Pending Admin Approval (${validity.slotHoursLabel})`,
      });
    }

    for (const a of BookingEngine.getAllAllocations()) {
      if (a.status !== "active" && a.status !== "payment_hold") continue;
      if (a.seatId.startsWith("seat-N")) continue; // ignore internal non-floorplan simulation seed ids
      const overlaps = doDateAndTimeSlotsOverlap(reqSlot, {
        startDate: a.startDate,
        endDate: a.endDate,
      });
      if (!overlaps) continue;

      const normSeat = normalizeSeatId(a.seatId);
      setConflict(conflicts, normSeat, {
        status: a.status === "active" ? "unavailable" : "temporarily_held",
        reason:
          a.status === "active"
            ? `Booked & Frozen (${a.startDate} to ${a.endDate})`
            : `Active Payment Hold (${a.startDate} to ${a.endDate})`,
      });
    }
  }

  return SEATS_FIXTURE_18.map((seat) => {
    const conflict = conflicts.get(seat.id);
    if (conflict) {
      return {
        seat,
        status: conflict.status,
        statusMessage: conflict.reason,
      };
    }
    return {
      seat,
      status: "available" as SeatStatus,
      statusMessage: "Available for selected date & time slot",
    };
  });
}
